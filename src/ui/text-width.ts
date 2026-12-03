// The text width of the rich diff (spec R41, D53): headings, paragraphs, and
// the text of list items fit in it; tables, code blocks, and images keep the
// full width of the view. A table cell keeps to it where its content can wrap.
import type { Direction } from "./navigate";
import { strokeIcon } from "./switch";

/** The steps in characters per line, narrowest first; null is full width (D53). */
export const TEXT_WIDTHS = [70, 85, 100, 120, 140] as const;
export type TextWidth = (typeof TEXT_WIDTHS)[number] | null;

/** The average width of a character of English text in the view font, 14 px system UI (checked on 2026-12-02, D53). */
export const CHAR_WIDTH_PX = 6.66;

/** The custom property on the element html that styles.css reads (D53). */
export const TEXT_WIDTH_PROPERTY = "--brx-text-width";
/** Sent on the document after a button changed the text width, so that the app saves it (R41). */
export const TEXT_WIDTH_EVENT = "brx-text-width";

export const WIDTH_BUTTON_CLASS = "brx-width-button";
/** On a group of buttons whose view has not rendered: its width buttons stay disabled (R43, D55). */
export const DISABLED_ATTR = "aria-disabled";
/** The wrapper of an inline run of a list item (D53). */
export const LIST_TEXT_CLASS = "brx-li-text";
/** The wrapper of the content of a table cell (D53). */
export const CELL_CLASS = "brx-cell";

/** The block padding and the bar of a block, and the padding and the border of a side in the side-by-side layout (D53). */
const BLOCK_EDGES_PX = 23;
const SIDE_EDGES_PX = 21;

/** Narrower text: arrows from the edges to a narrow column. Wider text: arrows from the middle to wide edges, as Confluence's page width icons. */
const BUTTONS: Array<{ direction: Direction; label: string; paths: string[] }> = [
  {
    direction: -1,
    label: "Narrower text",
    paths: ["M1 8h4", "M3 5.75 5.25 8 3 10.25", "M6.75 3.5v9", "M15 8h-4", "M13 5.75 10.75 8 13 10.25", "M9.25 3.5v9"],
  },
  {
    direction: 1,
    label: "Wider text",
    paths: ["M3.5 8h9", "M5.75 5.75 3.5 8l2.25 2.25", "M10.25 5.75 12.5 8l-2.25 2.25", "M1.25 3.5v9", "M14.75 3.5v9"],
  },
];

/** Children of a list item that are blocks; all other nodes are inline content. */
const BLOCK_TAGS = new Set([
  "ADDRESS",
  "ARTICLE",
  "ASIDE",
  "BLOCKQUOTE",
  "DETAILS",
  "DIV",
  "DL",
  "FIELDSET",
  "FIGURE",
  "FOOTER",
  "H1",
  "H2",
  "H3",
  "H4",
  "H5",
  "H6",
  "HEADER",
  "HR",
  "MAIN",
  "NAV",
  "OL",
  "P",
  "PRE",
  "SECTION",
  "TABLE",
  "UL",
]);

/** The width of a step in pixels. */
export function textWidthPx(width: Exclude<TextWidth, null>): number {
  return Math.round(width * CHAR_WIDTH_PX);
}

/** A saved value as a step; any other value is full width. */
export function parseTextWidth(value: unknown): TextWidth {
  return TEXT_WIDTHS.find((w) => w === value) ?? null;
}

/** The text width of the page, from the custom property on html. */
export function textWidthOf(doc: Document): TextWidth {
  const px = parseFloat(doc.documentElement.style.getPropertyValue(TEXT_WIDTH_PROPERTY));
  return TEXT_WIDTHS.find((w) => textWidthPx(w) === px) ?? null;
}

/**
 * The next step (R41). A step that is not narrower than `room`, the width for
 * text in the view in pixels, looks the same as full width, so it is skipped:
 * Narrower text goes to the widest step below the room (to the narrowest step
 * when none is below it), and Wider text goes to full width when the next step
 * is not below the room. Without layout, the room is unknown and steps go one by one.
 */
export function nextTextWidth(current: TextWidth, direction: Direction, room = Infinity): TextWidth {
  if (direction > 0) {
    if (current === null) return null;
    const next = TEXT_WIDTHS.find((w) => w > current);
    return next === undefined || textWidthPx(next) >= room ? null : next;
  }
  const below = TEXT_WIDTHS.filter((w) => current === null || w < current);
  return below.filter((w) => textWidthPx(w) < room).at(-1) ?? below[0] ?? current;
}

/** The width for text in pixels in a rich diff document: one column, or a side of two (D53). Infinity without layout. */
export function textRoom(body: Element, columns: 1 | 2): number {
  const width = body.clientWidth;
  if (width <= 0) return Infinity;
  return columns === 2 ? width / 2 - SIDE_EDGES_PX : width - BLOCK_EDGES_PX;
}

function describeWidth(width: TextWidth): string {
  return width === null ? "full width" : `${width} characters per line`;
}

/** Narrower text is off at the narrowest step, Wider text at full width; the tooltip shows the current width (R41). */
function syncButton(button: HTMLButtonElement, width: TextWidth): void {
  const narrower = button.dataset["direction"] === "-1";
  // Buttons of a view that has not rendered stay disabled (R43, D55).
  button.disabled = button.closest(`[${DISABLED_ATTR}="true"]`) !== null || (narrower ? width === TEXT_WIDTHS[0] : width === null);
  button.title = `${button.getAttribute("aria-label") ?? ""} (now: ${describeWidth(width)})`;
}

/** Sets the text width of the page and updates the buttons of all views on it (R41, D53). */
export function applyTextWidth(doc: Document, width: TextWidth): void {
  const root = doc.documentElement;
  if (width === null) {
    root.style.removeProperty(TEXT_WIDTH_PROPERTY);
    if (root.getAttribute("style") === "") root.removeAttribute("style");
  } else {
    root.style.setProperty(TEXT_WIDTH_PROPERTY, `${textWidthPx(width)}px`);
  }
  syncWidthButtons(doc, width);
}

/** Updates the width buttons under `root` to `width`, for example buttons that were not on the page while the width changed. */
export function syncWidthButtons(root: ParentNode, width: TextWidth): void {
  for (const button of Array.from(root.querySelectorAll<HTMLButtonElement>(`.${WIDTH_BUTTON_CLASS}`))) syncButton(button, width);
}

/** The buttons Narrower text and Wider text for the file header of a view (R41, R43). */
export function widthButtons(doc: Document): HTMLElement {
  const box = doc.createElement("div");
  box.className = "brx-width";
  box.setAttribute("role", "group");
  box.setAttribute("aria-label", "Text width");
  const width = textWidthOf(doc);
  for (const { direction, label, paths } of BUTTONS) {
    const button = doc.createElement("button");
    button.type = "button";
    button.className = WIDTH_BUTTON_CLASS;
    button.dataset["direction"] = String(direction);
    button.setAttribute("aria-label", label);
    button.append(strokeIcon(doc, paths));
    syncButton(button, width);
    box.append(button);
  }
  return box;
}

/**
 * A click on a width button of `view`: sets the next width on the page and
 * sends TEXT_WIDTH_EVENT on the document (R41). `columns` is 2 while the view
 * shows the side-by-side layout.
 */
export function stepTextWidth(view: Element, direction: Direction, columns: 1 | 2): void {
  const doc = view.ownerDocument;
  const body = view.querySelector(":scope > .brx-doc");
  const current = textWidthOf(doc);
  const next = nextTextWidth(current, direction, body ? textRoom(body, columns) : Infinity);
  if (next === current) return;
  applyTextWidth(doc, next);
  doc.dispatchEvent(new Event(TEXT_WIDTH_EVENT));
}

/** True for nodes that show something: elements and text that is not only whitespace. */
function hasContent(nodes: Node[]): boolean {
  return nodes.some((n) => n.nodeType === Node.ELEMENT_NODE || (n.nodeType === Node.TEXT_NODE && /\S/.test(n.nodeValue ?? "")));
}

function wrap(doc: Document, className: string, nodes: Node[]): HTMLDivElement {
  const box = doc.createElement("div");
  box.className = className;
  nodes[0]?.parentNode?.insertBefore(box, nodes[0]);
  box.append(...nodes);
  return box;
}

/** Puts each inline run of a list item into div.brx-li-text; block children stay (D53). */
function wrapListText(li: Element): void {
  let run: Node[] = [];
  const flush = () => {
    if (hasContent(run)) wrap(li.ownerDocument, LIST_TEXT_CLASS, run);
    run = [];
  };
  for (const child of Array.from(li.childNodes)) {
    if (child.nodeType === Node.ELEMENT_NODE && BLOCK_TAGS.has((child as Element).tagName)) flush();
    else run.push(child);
  }
  flush();
}

/**
 * Adds the wrappers of the text width to a rendered document (R41, D53): one
 * per inline run of each list item and one per non-empty table cell. Runs
 * after the marks, so the atom signatures of words.ts do not see the wrappers.
 */
export function wrapForTextWidth(root: ParentNode): void {
  for (const li of Array.from(root.querySelectorAll("li"))) wrapListText(li);
  for (const cell of Array.from(root.querySelectorAll("td, th"))) {
    const content = Array.from(cell.childNodes);
    if (hasContent(content)) wrap(cell.ownerDocument, CELL_CLASS, content);
  }
}
