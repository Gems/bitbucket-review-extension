// Collapsed unchanged blocks (spec R28, D31). Like Bitbucket's diff hunks, the
// rich view shows each change with CONTEXT_BLOCKS unchanged blocks around it.
// A longer run of unchanged blocks becomes a gap bar; its buttons show more
// blocks, and Shift + click shows all of them. "Entire file" shows every block (R29).

/** Unchanged blocks shown before and after each change. */
export const CONTEXT_BLOCKS = 1;
/** Blocks that one click on ↓ or ↑ shows. */
export const STEP_BLOCKS = 3;
/** A shorter run of unchanged blocks is shown, not collapsed. */
export const MIN_GAP_BLOCKS = 2;

export const GAP_CLASS = "brx-gap";
export const GAP_BUTTON_CLASS = "brx-gap-button";
export const COLLAPSED_CLASS = "brx-collapsed";
export const ENTIRE_BUTTON_CLASS = "brx-entire-button";
/** On a rich view while it shows the entire file (spec R29, D55). */
export const ENTIRE_ATTR = "data-brx-entire";

export type Expand = "down" | "up" | "all";

const CHANGE = ".brx-block-modified, .brx-block-added, .brx-block-removed";
const CHANGED_ITEM = ".brx-li-modified, .brx-li-added, .brx-li-removed";

function isChange(box: Element): boolean {
  return box.matches(CHANGE) || box.querySelector(CHANGED_ITEM) !== null;
}

/** The blocks of a document: unified block boxes, or side-by-side rows and list groups. */
function blocksOf(doc: Element): HTMLElement[] {
  return Array.from(doc.children).filter((e): e is HTMLElement => !e.classList.contains(GAP_CLASS));
}

/** The collapsed blocks that follow a gap bar. */
function hiddenAfter(gap: Element): HTMLElement[] {
  const out: HTMLElement[] = [];
  for (let e = gap.nextElementSibling; e?.classList.contains(COLLAPSED_CLASS); e = e.nextElementSibling) {
    out.push(e as HTMLElement);
  }
  return out;
}

function button(doc: Document, expand: Expand, text: string, label: string): HTMLButtonElement {
  const b = doc.createElement("button");
  b.type = "button";
  b.className = expand === "all" ? `${GAP_BUTTON_CLASS} brx-gap-label` : GAP_BUTTON_CLASS;
  b.dataset["expand"] = expand;
  b.textContent = text;
  b.setAttribute("aria-label", label);
  b.title = expand === "all" ? label : `${label} (Shift + click: all)`;
  return b;
}

/** Updates the buttons and the count of a gap bar; removes it when no block is left behind it. */
function refreshGap(gap: HTMLElement): void {
  const hidden = hiddenAfter(gap);
  if (hidden.length === 0) {
    gap.remove();
    return;
  }
  const doc = gap.ownerDocument;
  const atStart = gap.previousElementSibling === null;
  const atEnd = hidden[hidden.length - 1]?.nextElementSibling === null;
  const n = hidden.length;
  const buttons: HTMLButtonElement[] = [];
  if (!atStart) buttons.push(button(doc, "down", "↓", "Show more blocks below"));
  if (!atEnd) buttons.push(button(doc, "up", "↑", "Show more blocks above"));
  buttons.push(button(doc, "all", `${n} unchanged ${n === 1 ? "block" : "blocks"}`, "Show all unchanged blocks"));
  gap.replaceChildren(...buttons);
}

/** Shows every block and removes the gap bars. */
export function expandAll(doc: Element): void {
  for (const gap of Array.from(doc.querySelectorAll(`:scope > .${GAP_CLASS}`))) gap.remove();
  for (const box of blocksOf(doc)) box.classList.remove(COLLAPSED_CLASS);
}

/** Collapses each run of unchanged blocks that is not next to a change (spec R28). */
export function collapseUnchanged(doc: Element): void {
  expandAll(doc);
  const boxes = blocksOf(doc);
  const changed = boxes.map(isChange);
  const near = (i: number) => changed.slice(Math.max(0, i - CONTEXT_BLOCKS), i + CONTEXT_BLOCKS + 1).some(Boolean);
  let i = 0;
  while (i < boxes.length) {
    if (near(i)) {
      i++;
      continue;
    }
    let end = i;
    while (end < boxes.length && !near(end)) end++;
    if (end - i >= MIN_GAP_BLOCKS) {
      const gap = doc.ownerDocument.createElement("div");
      gap.className = GAP_CLASS;
      boxes[i]?.before(gap);
      for (const box of boxes.slice(i, end)) box.classList.add(COLLAPSED_CLASS);
      refreshGap(gap);
    }
    i = end;
  }
}

/**
 * Shows collapsed blocks of a gap: "down" shows the first STEP_BLOCKS (below
 * the blocks above the gap), "up" the last STEP_BLOCKS (above the blocks
 * below the gap), and "all" every block of the gap.
 */
export function expandGap(gap: HTMLElement, expand: Expand): void {
  const hidden = hiddenAfter(gap);
  if (expand === "all" || hidden.length <= STEP_BLOCKS) {
    for (const box of hidden) box.classList.remove(COLLAPSED_CLASS);
  } else if (expand === "down") {
    const shown = hidden.slice(0, STEP_BLOCKS);
    for (const box of shown) box.classList.remove(COLLAPSED_CLASS);
    shown[shown.length - 1]?.after(gap);
  } else {
    for (const box of hidden.slice(-STEP_BLOCKS)) box.classList.remove(COLLAPSED_CLASS);
  }
  refreshGap(gap);
}

/** True when the rich view shows the entire file. */
export function isEntireFile(view: Element): boolean {
  return view.hasAttribute(ENTIRE_ATTR);
}

/** Shows the entire file, or only the changes with their context (spec R29). The toggle in the file header shows the state (R43). */
export function setEntireFile(view: Element, entire: boolean): void {
  const doc = view.querySelector(".brx-doc");
  if (!doc) return;
  if (entire) expandAll(doc);
  else collapseUnchanged(doc);
  view.toggleAttribute(ENTIRE_ATTR, entire);
}
