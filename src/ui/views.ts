// The rich diff view built from block operations (spec "Views").
import type { Tokens } from "marked";
import { FRONT_MATTER, type Block, type BlockOp, type DiffOptions, type FrontMatterToken } from "../markdown/blocks";
import { FRONT_MATTER_CLASS, loadGatedImage, renderListItem, renderTokens, type FileRef } from "../markdown/render";
import { markCodeLines, markTable, markWords, type MarkResult } from "../markdown/words";
import { collapseUnchanged, ENTIRE_BUTTON_CLASS, expandGap, GAP_BUTTON_CLASS, isEntireFile, setEntireFile, type Expand } from "./gaps";
import { CHANGE_KINDS, countChanges, goToChange, SHORTCUTS, type ChangeKind, type Direction } from "./navigate";
import { stepTextWidth, WIDTH_BUTTON_CLASS, widthButtons, wrapForTextWidth } from "./text-width";

/** Class of the side-by-side document. */
export const SPLIT_CLASS = "brx-sbs";
/** Class of a view that shows the side-by-side document. */
export const SPLIT_VIEW_CLASS = "brx-content-sbs";

export type ViewInput = {
  ops: BlockOp[];
  oldFile: FileRef | null;
  newFile: FileRef | null;
  /** Notes shown above the document, for example "Renamed from a.md". */
  banners: string[];
  /** The options of the block alignment that gave `ops`; code lines and table rows compare with the same rule (spec R40, D52). */
  options?: DiffOptions;
};

export const COMMENTS_NOTE = "Inline comments are visible only in Diff mode.";

const KIND_LABELS: Record<ChangeKind, string> = { modified: "changed", added: "added", removed: "removed" };

/** Navigation buttons: next change first, as the user asked (↓↑). */
export const NAV_BUTTONS: Array<{ direction: Direction; text: string; label: string; keys: string[] }> = [
  { direction: 1, text: "↓", label: "Next change", keys: SHORTCUTS.next },
  { direction: -1, text: "↑", label: "Previous change", keys: SHORTCUTS.previous },
];

export function el<K extends keyof HTMLElementTagNameMap>(doc: Document, tag: K, className?: string, text?: string) {
  const e = doc.createElement(tag);
  if (className) e.className = className;
  if (text !== undefined) e.textContent = text;
  return e;
}

function renderBlock(block: Block, file: FileRef | null): DocumentFragment {
  return renderTokens([block.token], file);
}

/** Word, line, or cell marks for a modified block pair; null to fall back to removed + added. */
function markPair(op: Extract<BlockOp, { op: "modified" }>, input: ViewInput, doc: Document): MarkResult<Node> | null {
  const { oldFile, newFile, options = {} } = input;
  const type = op.new.token.type;
  if (type === "code") {
    const a = op.old.token as Tokens.Code;
    const b = op.new.token as Tokens.Code;
    return markCodeLines(a.text, b.text, b.lang, doc, options);
  }
  if (type === FRONT_MATTER) {
    const a = op.old.token as FrontMatterToken;
    const b = op.new.token as FrontMatterToken;
    const marks = markCodeLines(a.text, b.text, "yaml", doc, options);
    marks.unified.classList.add(FRONT_MATTER_CLASS);
    return marks;
  }
  const oldFrag = renderBlock(op.old, oldFile);
  const newFrag = renderBlock(op.new, newFile);
  return type === "table" ? markTable(oldFrag, newFrag, options) : markWords(oldFrag, newFrag);
}

export function notesEl(doc: Document, notes: string[]): HTMLElement | null {
  if (notes.length === 0) return null;
  const box = el(doc, "div", "brx-notes");
  for (const n of notes) box.append(el(doc, "div", "brx-note", n));
  return box;
}

function blockBox(doc: Document, kind: string, content: Node, notes: string[] = []): HTMLElement {
  const box = el(doc, "div", `brx-block brx-block-${kind}`);
  const n = notesEl(doc, notes);
  if (n) box.append(n);
  box.append(content);
  return box;
}

type ItemRender = { li: HTMLLIElement; kind: string; notes: string[] };

/** Renders the item operations of a list in document order. */
function listItems(op: Extract<BlockOp, { op: "list" }>, oldFile: FileRef | null, newFile: FileRef | null): ItemRender[] {
  const oldList = op.old.token as Tokens.List;
  const newList = op.new.token as Tokens.List;
  const oldItem = (b: Block) => renderListItem(oldList, b.token as Tokens.ListItem, oldFile);
  const newItem = (b: Block) => renderListItem(newList, b.token as Tokens.ListItem, newFile);
  const out: ItemRender[] = [];
  for (const item of op.items) {
    switch (item.op) {
      case "equal":
        out.push({ li: newItem(item.new), kind: "equal", notes: [] });
        break;
      case "removed":
        out.push({ li: oldItem(item.old), kind: "removed", notes: [] });
        break;
      case "added":
        out.push({ li: newItem(item.new), kind: "added", notes: [] });
        break;
      case "modified":
      case "list": {
        const marks = markWords(oldItem(item.old), newItem(item.new));
        if (!marks) {
          out.push({ li: oldItem(item.old), kind: "removed", notes: [] }, { li: newItem(item.new), kind: "added", notes: [] });
        } else {
          // A changed source with the same rendered text has the bar and no marks (R20).
          out.push({ li: marks.unified, kind: "modified", notes: item.notes });
        }
        break;
      }
    }
  }
  return out;
}

export function listContainer(doc: Document, list: Tokens.List): HTMLOListElement | HTMLUListElement {
  if (!list.ordered) return el(doc, "ul", "brx-list");
  const ol = el(doc, "ol", "brx-list");
  if (typeof list.start === "number" && list.start !== 1) ol.start = list.start;
  return ol;
}

function fillList(container: HTMLOListElement | HTMLUListElement, items: ItemRender[], numbered: boolean, start: number): void {
  let n = start;
  for (const item of items) {
    item.li.classList.add(`brx-li-${item.kind}`);
    if (numbered) {
      if (item.kind === "removed") item.li.classList.add("brx-li-unnumbered");
      else item.li.value = n++;
    }
    const notes = notesEl(container.ownerDocument, item.notes);
    if (notes) item.li.prepend(notes);
    container.append(item.li);
  }
}

export function startOf(list: Tokens.List): number {
  return typeof list.start === "number" ? list.start : 1;
}

function documentView(input: ViewInput, doc: Document): HTMLElement {
  const root = el(doc, "div", "brx-doc");
  for (const op of input.ops) {
    if (op.op === "equal") {
      root.append(blockBox(doc, "equal", renderBlock(op.new, input.newFile)));
    } else if (op.op === "removed") {
      root.append(blockBox(doc, "removed", renderBlock(op.old, input.oldFile)));
    } else if (op.op === "added") {
      root.append(blockBox(doc, "added", renderBlock(op.new, input.newFile)));
    } else if (op.op === "modified") {
      const marks = markPair(op, input, doc);
      if (!marks) {
        root.append(blockBox(doc, "removed", renderBlock(op.old, input.oldFile)));
        root.append(blockBox(doc, "added", renderBlock(op.new, input.newFile)));
      } else {
        // A changed source with the same rendered text has the bar and no marks (R20).
        root.append(blockBox(doc, "modified", marks.unified, op.notes));
      }
    } else {
      const newList = op.new.token as Tokens.List;
      const container = listContainer(doc, newList);
      fillList(container, listItems(op, input.oldFile, input.newFile), newList.ordered, startOf(newList));
      // A list with a note (for example, bulleted to numbered) is a changed block; its items have their own bars.
      root.append(blockBox(doc, op.notes.length > 0 ? "modified" : "list", container, op.notes));
    }
  }
  return root;
}

/** Counts of changed, added, and removed blocks (spec R22). */
function summaryEl(doc: Document, counts: Record<ChangeKind, number>): HTMLElement {
  const box = el(doc, "div", "brx-summary");
  for (const kind of CHANGE_KINDS) {
    const n = counts[kind];
    box.append(el(doc, "span", `brx-count brx-count-${kind}${n === 0 ? " brx-count-zero" : ""}`, `${n} ${KIND_LABELS[kind]}`));
  }
  return box;
}

/** Buttons that go to the next and the previous change (spec R23). */
function navEl(doc: Document, enabled: boolean): HTMLElement {
  const box = el(doc, "div", "brx-nav");
  for (const { direction, text, label, keys } of NAV_BUTTONS) {
    const b = el(doc, "button", "brx-nav-button", text);
    b.type = "button";
    b.dataset["direction"] = String(direction);
    b.title = `${label} (${keys.join(" + ")})`;
    b.setAttribute("aria-label", label);
    b.disabled = !enabled;
    box.append(b);
  }
  return box;
}

/** Toggle between only the changes with their context and the entire file (spec R28, R29). */
function entireButton(doc: Document): HTMLButtonElement {
  const b = el(doc, "button", ENTIRE_BUTTON_CLASS, "Entire file");
  b.type = "button";
  b.title = "Show the entire file, or only the changes";
  b.setAttribute("aria-pressed", "false");
  return b;
}

/** Builds the rich diff view of one file: the changes with their context; runs of unchanged blocks are collapsed. */
export function buildView(input: ViewInput, doc: Document = document): HTMLElement {
  const view = el(doc, "div", "brx-content");
  const body = documentView(input, doc);
  wrapForTextWidth(body);
  const counts = countChanges(body);
  const head = el(doc, "div", "brx-banners");
  for (const b of input.banners) head.append(el(doc, "div", "brx-banner", b));
  head.append(summaryEl(doc, counts), el(doc, "div", "brx-banner", COMMENTS_NOTE));
  head.append(widthButtons(doc), entireButton(doc), navEl(doc, counts.modified + counts.added + counts.removed > 0));
  collapseUnchanged(body);
  view.append(head, body);
  view.addEventListener("click", (event) => {
    const target = event.target as Element | null;
    const gate = target?.closest?.(".brx-img-gate-button")?.closest(".brx-img-gate");
    if (gate) loadGatedImage(gate);
    const nav = target?.closest?.<HTMLButtonElement>(".brx-nav-button");
    if (nav) goToChange(doc, nav.dataset["direction"] === "-1" ? -1 : 1, nav);
    const width = target?.closest?.<HTMLButtonElement>(`.${WIDTH_BUTTON_CLASS}`);
    if (width) stepTextWidth(view, width.dataset["direction"] === "-1" ? -1 : 1, view.classList.contains(SPLIT_VIEW_CLASS) ? 2 : 1);
    const gapButton = target?.closest?.<HTMLButtonElement>(`.${GAP_BUTTON_CLASS}`);
    const gap = gapButton?.parentElement;
    if (gapButton && gap) expandGap(gap, event.shiftKey ? "all" : ((gapButton.dataset["expand"] ?? "all") as Expand));
    if (target?.closest?.(`.${ENTIRE_BUTTON_CLASS}`)) setEntireFile(view, !isEntireFile(view));
  });
  return view;
}
