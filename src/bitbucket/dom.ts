// The only module that knows Bitbucket's DOM (spec R10). It never matches UI text.
//
// Page structure, checked on 2026-11-24 (docs/markdown-rich-diff/spike.md, S6):
//
//   div                                       file wrapper
//     div#chg-<path>                          empty scroll anchor; position: absolute, 110 px above the card (2026-11-26)
//     div
//       article[data-qa="branch-diff-file"]   card (after lazy load)
//         div
//           [data-qa="bk-file__header"]       header
//             ...
//             div
//               div                           "Viewed" checkbox
//               [data-qa="bk-file__actions"]  comment button (signed in), "…" menu
//           div.rah-static > div              collapse wrapper
//             [data-qa="bk-file__content"]    diff body
//               div ...                       file-level comments and the file comment form
//               div[role="grid"]              diff lines with inline comments; class "side-by-side" in the side-by-side view
//                 ... [role="row"]            one [data-qa="code-line"] cell, or two side by side
//
// The file comment form ("Add file-level comment" in the header) opens inside
// the diff body, before the grid (checked on 2026-11-26). So Rich diff mode
// hides only the grid; styles.css hides it with `.brx-diff-hidden > [role="grid"]`.
//
// The item "View side-by-side" / "View unified" of the file menu "…"
// (data-qa="pr-diff-file-side-by-side") toggles the grid in place, also while
// Rich diff mode hides it (checked on 2026-11-26).
//
// Before lazy load, the card is a placeholder: pre[data-testid="pr-diff-placeholder-wrapper"].
//
// File menu ("…" in the header), checked on 2026-11-26: the button
// [data-qa="bk-file__menu"] button has aria-controls="<id>"; the menu with that
// id is in a portal outside the card. Items are [role="menuitem"] with data-qa,
// for example "pr-diff-file-view-entire-file" (opens a modal with the entire
// file) and "pr-diff-file-side-by-side".
//
// "View entire file" modal, checked on 2026-11-26 (README.md of PR #44 in
// atlassian/aws-s3-deploy). It is a portal at the end of the page; Bitbucket
// removes it when it closes.
//
//   section[data-testid="modal-dialog"]
//     [data-testid="modal-dialog--header"]      display: flex; justify-content: space-between (2026-12-03)
//       h1 > ... h2[data-qa="bk-filepath"]      title
//       button[data-testid="view-entire-file-dropdown-menu--trigger"]   "…" menu, 32 × 32 px
//     [data-testid="modal-dialog--scrollable"]  the scrolling region; no padding
//       [data-testid="modal-dialog--body"]
//         div > div > div > div[role="grid"]    the entire file as one hunk; class "side-by-side" side by side
//     [data-testid="modal-dialog--footer"]      "Close"
//
// The "…" menu of the modal has the item "pr-diff-file-side-by-side"; it
// toggles the grid of the modal and the grid of the card together.
//
// PR page header, checked on 2026-11-26 (PR #44 in atlassian/aws-s3-deploy).
// The page scrolls in a container under Bitbucket's top bar, not in the window.
//
//   div                                         page content; spans the whole scroll height
//     div                                       header block
//       div > [data-testid="pr-header"] > div
//         nav, div                              breadcrumbs, title (h1)
//         div                                   row: author, branches [data-qa="pr-branches-and-state-styles"], Approve
//       div#sticky-header-content               Bitbucket's compact copy of the header (position: fixed),
//                                               filled while the header block is out of view
//     div > div
//       nav > [role="tablist"]                  PR tabs
//       [role="tabpanel"] > div
//         div                                   Files changed: filter bar with [data-testid="progress-bar"]
//         div                                   file tree and diffs
//
// File headers and the file tree are sticky at `top: var(--pr-compact-header-bottom)`;
// an element between the scroll container and the page content sets that variable inline.
// Checked on 2026-12-03: a file header has `top: var(--pr-compact-header-bottom, 0)`,
// z-index 180, `flex-wrap: wrap`, and `min-height: 40px`; a long path wraps it, so
// its height differs per file. Its right part is "Viewed", the switch of the
// extension, and [data-qa="bk-file__actions"] with the comment button and the
// "…" menu: subtle icon buttons of 32 × 32 px (spec R43, D55).
//
// Dialog "Global diff view settings" (the settings button at the right end of
// the filter bar), checked on 2026-12-02 (PR #44 of atlassian/aws-s3-deploy,
// signed out; spec R40, D51):
//
//   section[data-testid="modal-dialog"]
//     form                                    all fields and buttons
//       input#diff-settings-ignore-whitespace-toggle[name="shouldIgnoreWhitespace"]
//                                             "Whitespace changes"; checked while whitespace changes show
//       button[type="button"]                 Cancel
//       button[type="submit"]                 Save
//
// Right group of the filter bar of the Files changed tab, checked on 2026-12-03
// (PR #44 of atlassian/aws-s3-deploy, signed out; spec R45, D57):
//
//   div                                       display: flex; gap: 8px
//     div                                     "N of M files viewed" with [data-testid="progress-bar"]
//     span > h6                               "1 of 2"; only with Load files: Individually
//     span                                    file buttons; only with Load files: Individually
//       div[role="presentation"] > button     Previous file: no aria-haspopup, no data-qa, no test id
//       div[role="presentation"] > button     Next file
//     button                                  settings (dialog "Global diff view settings")
//
// The file buttons and the settings button are 32 × 32 px with a border of 1 px
// in --ds-border (from ::after), 4 px apart; the extension's buttons ↑ and ↓
// go between the file buttons, or before the settings button.
//
// File tree, checked on 2026-12-03 (PR #44 of atlassian/aws-s3-deploy, signed
// out; spec R44, D56):
//
//   section[aria-expanded]                    sticky
//     div[role="region"]
//       div#file-tree
//         div                                 scroll container (overflow-y: auto)
//           div, div                          Filter files and Search changes; "Lines updated" (not sticky)
//           ul[role="list"]
//             li > a[href="#chg-<path>"]      a file; the path is not encoded
//             li > button[aria-expanded] + ul a folder; a collapsed folder has no list in the DOM
//
// The List view and both modes of "Load files" have the same entries. The
// current file shows only as a background through a generated class, so the
// extension does not read it. Bitbucket never scrolls the tree itself.
//
// Keyboard shortcut dialog (Help > Keyboard shortcuts, or ?), checked on 2026-11-25:
//
//   section[data-testid="modal-dialog"]
//     [data-testid="modal-dialog--body"]
//       div                                   one section per group
//         h5                                  group title
//         dl
//           div > dt (action) + dd > div > kbd [span "+" kbd]

export const SELECTORS = {
  anchor: '[id^="chg-"]',
  card: 'article[data-qa="branch-diff-file"]',
  header: '[data-qa="bk-file__header"]',
  actions: '[data-qa="bk-file__actions"]',
  body: '[data-qa="bk-file__content"]',
  /** The diff lines in the diff body; the same selector is in styles.css. */
  diffLines: ':scope > [role="grid"]',
  row: '[role="row"]',
  codeLine: '[data-qa="code-line"]',
  /** A row of one line (or of one line pair, side by side) in a diff grid. */
  codeRow: '[role="row"][data-key="code-line"]',
  lineNumber: '[data-key="code-line-number"]',
  hunk: '[role="rowgroup"]',
  /** The permalink cell of a line; its id is "L<path>F<old>T<new>". */
  permalink: '[data-qa="code-line-permalink"]',
  placeholder: '[data-testid="pr-diff-placeholder-wrapper"]',
  /** "View entire file" in the file menu. */
  entireFileItem: '[data-qa="pr-diff-file-view-entire-file"]',
  modal: 'section[data-testid="modal-dialog"]',
  modalBody: '[data-testid="modal-dialog--body"]',
  /** The "…" menu of the "View entire file" modal; only that modal has it. */
  entireFileMenu: '[data-testid="view-entire-file-dropdown-menu--trigger"]',
  dialogBody: 'section[data-testid="modal-dialog"] [data-testid="modal-dialog--body"]',
  /** The checkbox "Whitespace changes" in the dialog "Global diff view settings" (spec R40, D51). */
  whitespaceToggle: "#diff-settings-ignore-whitespace-toggle",
  /** Bitbucket's compact copy of the PR header; its parent is the header block. The same selector is in styles.css. */
  compactHeader: "#sticky-header-content",
  prHeader: '[data-testid="pr-header"]',
  prBranches: '[data-qa="pr-branches-and-state-styles"]',
  /** The PR title in the header block; it also holds the edit button, whose label is not text. */
  prTitle: '[data-testid="pr-header"] h1',
  tablist: '[role="tablist"]',
  tabPanel: ':scope > [role="tabpanel"]',
  /** The progress bar "n of m files viewed" in the filter bar of the Files changed tab. */
  progress: '[data-testid="progress-bar"]',
  /** The cards in the right column of the Overview tab; the build card is one of its sections (build-status-refresh spec). */
  cardsList: '[data-testid="pr-cards-list"]',
  /** Parts of a card of the cards list, checked on 2026-12-01: the collapse button, the count in the title, and the panel. */
  cardButton: "[data-panel-button-wrapper] button",
  cardCount: "h2 strong",
  cardPanel: ".panel-content",
  /** Parts of a row of the build card: state icon, link, description, and time with the full date as its title. */
  rowIcon: '[role="img"]',
  rowLink: "a[href]",
  rowDescription: "small[title]",
  rowTime: "small > span[title]",
  /** Bitbucket's file tree (spec R44, D56). */
  tree: "#file-tree",
  /** The entries of the files in the file tree; folders are buttons. */
  treeEntry: '#file-tree a[href^="#chg-"]',
} as const;

export type BuildCardParts = {
  button: HTMLElement | null;
  count: HTMLElement | null;
  panel: HTMLElement | null;
  /** The element that holds the rows, one per build. */
  rows: HTMLElement | null;
};

export function buildCardParts(card: Element): BuildCardParts {
  const panel = card.querySelector<HTMLElement>(SELECTORS.cardPanel);
  return {
    button: card.querySelector<HTMLElement>(SELECTORS.cardButton),
    count: card.querySelector<HTMLElement>(SELECTORS.cardCount),
    panel,
    rows: (panel?.firstElementChild as HTMLElement | null | undefined) ?? null,
  };
}

export type BuildRowParts = {
  icon: HTMLElement | null;
  link: HTMLAnchorElement | null;
  /** The element around the link with the name as its title. */
  name: HTMLElement | null;
  description: HTMLElement | null;
  time: HTMLElement | null;
};

export function buildRowParts(row: Element): BuildRowParts {
  const link = row.querySelector<HTMLAnchorElement>(SELECTORS.rowLink);
  return {
    icon: row.querySelector<HTMLElement>(SELECTORS.rowIcon),
    link,
    name: link?.parentElement?.closest<HTMLElement>("[title]") ?? null,
    description: row.querySelector<HTMLElement>(SELECTORS.rowDescription),
    time: row.querySelector<HTMLElement>(SELECTORS.rowTime),
  };
}

/** The cards list of the Overview tab; null on other tabs. */
export function cardsList(doc: Document): Element | null {
  return doc.querySelector(SELECTORS.cardsList);
}

/**
 * Bitbucket's build cards: the child sections of the cards list with a link to
 * one of the status URLs, in page order. Usually one; while React renders the
 * card again, also two (build-status-refresh BD21). The card has only an
 * English label, which R10 forbids to match (BD13).
 */
export function buildCards(list: Element, urls: ReadonlySet<string>): Element[] {
  if (urls.size === 0) return [];
  return Array.from(list.children).filter(
    (child) =>
      child.tagName === "SECTION" &&
      Array.from(child.querySelectorAll<HTMLAnchorElement>("a[href]")).some((link) => urls.has(link.href) || urls.has(link.getAttribute("href") ?? "")),
  );
}

/** Marks the section that the extension adds to Bitbucket's shortcut dialog. */
const HELP_MARK = "data-brx-shortcuts";

export type ShortcutRow = { action: string; keys: string[] };

export type Card = {
  root: HTMLElement;
  header: HTMLElement;
  body: HTMLElement;
  /** Container of the header buttons after the "Viewed" checkbox; null if not found. */
  actions: HTMLElement | null;
};

const warned = new Set<string>();

export function warnOnce(name: string): void {
  if (warned.has(name)) return;
  warned.add(name);
  console.warn(`[brx] selector ${name} did not match`);
}

function anchorIds(path: string): string[] {
  const encoded = encodeURIComponent(path);
  const perSegment = path.split("/").map(encodeURIComponent).join("/");
  return [...new Set([`chg-${path}`, `chg-${encoded}`, `chg-${perSegment}`])];
}

/**
 * Finds the diff card of a file by its anchor "chg-<path>".
 * Returns null while the card is a lazy-load placeholder.
 */
export function findCard(path: string, doc: Document = document): Card | null {
  let anchor: HTMLElement | null = null;
  for (const id of anchorIds(path)) {
    anchor = doc.getElementById(id);
    if (anchor) break;
  }
  const wrapper = anchor?.parentElement;
  if (!wrapper) return null;
  const root = wrapper.querySelector<HTMLElement>(SELECTORS.card);
  if (!root) {
    if (!wrapper.querySelector(SELECTORS.placeholder)) warnOnce("card");
    return null;
  }
  const header = root.querySelector<HTMLElement>(SELECTORS.header);
  const body = root.querySelector<HTMLElement>(SELECTORS.body);
  if (!header || !body) {
    warnOnce(header ? "body" : "header");
    return null;
  }
  const actions = header.querySelector<HTMLElement>(SELECTORS.actions);
  if (!actions) warnOnce("actions");
  return { root, header, body, actions };
}

/**
 * The card and the "…" button of the file menu that contains `item`. The menu
 * is in a portal; the button names the menu, or an element around it, with aria-controls.
 */
export function menuOwner(item: Element, doc: Document): { card: HTMLElement; trigger: HTMLElement } | null {
  const ids = new Set<string>();
  for (let e: Element | null = item; e; e = e.parentElement) if (e.id) ids.add(e.id);
  for (const trigger of Array.from(doc.querySelectorAll<HTMLElement>("[aria-controls]"))) {
    if (!ids.has(trigger.getAttribute("aria-controls") ?? "")) continue;
    const card = trigger.closest<HTMLElement>(SELECTORS.card);
    if (card) return { card, trigger };
  }
  return null;
}

/** True when the diff body has the diff lines as a child element, so Rich diff mode can hide only them. */
export function hasDiffLines(body: HTMLElement): boolean {
  if (body.querySelector(SELECTORS.diffLines)) return true;
  warnOnce("diffLines");
  return false;
}

/**
 * The class of Bitbucket's diff grid in the side-by-side view. It is a state
 * name next to the class "bitkit-diff-wrapper-diff", not a generated class (D33).
 */
const SIDE_BY_SIDE_CLASS = "side-by-side";

/**
 * True for a row of an added or removed line in Bitbucket's diff. Checked on
 * 2026-11-26: the line cell [data-qa="code-line"] has the class type-add,
 * type-del, or type-normal, in both layouts. In the unified layout, the line
 * number cell of a changed line also has only one of data-old-line-number and
 * data-new-line-number; that is the second signal.
 */
function isChangedRow(row: Element): boolean {
  for (const cell of Array.from(row.querySelectorAll(SELECTORS.codeLine))) {
    if (cell.classList.contains("type-add") || cell.classList.contains("type-del")) return true;
    const n = cell.querySelector(SELECTORS.lineNumber);
    if (n && n.hasAttribute("data-old-line-number") !== n.hasAttribute("data-new-line-number")) return true;
  }
  return false;
}

/**
 * Runs of added and removed lines in Bitbucket's own diffs under `root`, in
 * document order (spec R32). A run ends at an unchanged line and at the end of
 * a hunk. Diffs that Rich diff mode hides are included; the caller skips
 * rows without a layout box.
 */
export function nativeChangeRuns(root: ParentNode): HTMLElement[][] {
  const runs: HTMLElement[][] = [];
  for (const grid of Array.from(root.querySelectorAll(`${SELECTORS.body} > [role="grid"]`))) {
    let run: HTMLElement[] = [];
    let hunk: Element | null = null;
    for (const row of Array.from(grid.querySelectorAll<HTMLElement>(SELECTORS.codeRow))) {
      const rowHunk = row.closest(SELECTORS.hunk);
      const changed = isChangedRow(row);
      if ((!changed || rowHunk !== hunk) && run.length > 0) {
        runs.push(run);
        run = [];
      }
      hunk = rowHunk;
      if (changed) run.push(row);
    }
    if (run.length > 0) runs.push(run);
  }
  return runs;
}

/**
 * Runs one of Bitbucket's single-key shortcuts, for example "j" (next file) or
 * "k" (previous file). Bitbucket reads these keys from keypress events and
 * ignores a synthetic keydown (checked on 2026-11-26). `init` gives the
 * physical key and Shift of a relayed key (spec D48).
 */
export function pressShortcut(doc: Document, key: string, init: Pick<KeyboardEventInit, "code" | "shiftKey"> = {}): void {
  const target = doc.activeElement ?? doc.body;
  const code = key.charCodeAt(0);
  const event: KeyboardEventInit & { which: number } = {
    key,
    code: `Key${key.toUpperCase()}`,
    charCode: code,
    keyCode: code,
    which: code,
    bubbles: true,
    cancelable: true,
    ...init,
  };
  target.dispatchEvent(new KeyboardEvent("keypress", event));
}

/** The file in the URL hash "#chg-<path>", which Bitbucket sets when it goes to a file; null without one. */
export function hashFile(doc: Document, hash = doc.location.hash): string | null {
  if (!hash.startsWith("#chg-")) return null;
  const path = hash.slice("#chg-".length);
  try {
    return decodeURIComponent(path);
  } catch {
    return path;
  }
}

/**
 * The entries of the files in Bitbucket's file tree, in document order. A file
 * in a collapsed folder or outside the filter has none (spec R44, D56).
 */
export function treeEntries(doc: Document): HTMLElement[] {
  return Array.from(doc.querySelectorAll<HTMLElement>(SELECTORS.treeEntry));
}

/** The file of a tree entry, decoded as hashFile decodes the URL hash (spec D56). */
export function treeEntryFile(entry: Element): string | null {
  return hashFile(entry.ownerDocument, entry.getAttribute("href") ?? "");
}

/** The entry of a file in Bitbucket's file tree, or null when the tree does not show it (spec R44, D56). */
export function treeEntry(doc: Document, path: string): HTMLElement | null {
  return treeEntries(doc).find((entry) => treeEntryFile(entry) === path) ?? null;
}

/** The scroll container of a tree entry: its nearest ancestor inside the tree that scrolls (spec D56). */
export function treeScroller(entry: Element): HTMLElement | null {
  const tree = entry.closest(SELECTORS.tree);
  const win = entry.ownerDocument.defaultView;
  if (!tree || !win) return null;
  for (let e = entry.parentElement; e && tree.contains(e); e = e.parentElement) {
    const overflow = win.getComputedStyle(e).overflowY;
    if (overflow === "auto" || overflow === "scroll") return e;
  }
  return null;
}

/**
 * The file of the card that contains `el`, from the anchor "chg-<path>" next
 * to the card; null outside a card, for example in a modal (spec R44, D56).
 * A rich view is in its card too.
 */
export function cardFile(el: Element): string | null {
  const wrapper = el.closest(SELECTORS.card)?.parentElement?.parentElement;
  const anchor = wrapper?.querySelector(`:scope > ${SELECTORS.anchor}`);
  return anchor ? hashFile(el.ownerDocument, `#${anchor.id}`) : null;
}

/**
 * True when the diff body shows the lines of this file. With "Load files:
 * Individually", Bitbucket reuses the card for the next file, so rows of the
 * old file can stay for a moment; the permalink id of a line names its file.
 */
export function showsDiffOf(body: HTMLElement, path: string): boolean {
  const id = body.querySelector(`:scope > [role="grid"] ${SELECTORS.permalink}`)?.id ?? "";
  return id.startsWith(`L${path}`) && /^[FT]\d/.test(id.slice(path.length + 1));
}

/** True when the page shows a diff: a rich diff view or one of Bitbucket's diff grids. */
export function hasDiff(doc: Document): boolean {
  return doc.querySelector(`.brx-doc, ${SELECTORS.body} > [role="grid"]`) !== null;
}

/** True when Bitbucket shows this diff grid side by side: it has the class "side-by-side", or a row has two code line cells. */
function isSideBySideGrid(grid: Element): boolean {
  if (grid.classList.contains(SIDE_BY_SIDE_CLASS)) return true;
  const row = grid.querySelector(SELECTORS.codeLine)?.closest(SELECTORS.row);
  return (row?.querySelectorAll(SELECTORS.codeLine).length ?? 0) > 1;
}

/** True when Bitbucket shows the diff of this body side by side (spec R30). */
export function isSideBySide(body: HTMLElement): boolean {
  const grid = body.querySelector(SELECTORS.diffLines);
  return grid !== null && isSideBySideGrid(grid);
}

/** The parts of the PR page header that the sticky header keeps in view (spec R34). */
export type PrHeader = {
  /** The header block, with the breadcrumbs, the title, and the row. */
  block: HTMLElement;
  /** The last row of the header block: author, branches, and Approve. */
  row: HTMLElement;
  /** The PR tabs. */
  tabs: HTMLElement;
  /** The filter bar of the Files changed tab; null on other tabs. */
  filters: HTMLElement | null;
};

/** The child of `ancestor` that contains `node`, or null. */
function childWith(ancestor: Element, node: Element): HTMLElement | null {
  let e: Element | null = node;
  while (e && e.parentElement !== ancestor) e = e.parentElement;
  return e as HTMLElement | null;
}

/**
 * The parts of the PR page header, or null while one of them is missing. The
 * tabs are searched after the header block, so the copy in Bitbucket's
 * compact header does not count.
 */
export function prHeader(doc: Document): PrHeader | null {
  const block = doc.querySelector(SELECTORS.compactHeader)?.parentElement;
  const inner = block?.querySelector(`${SELECTORS.prHeader} > div`);
  const branches = inner?.querySelector(SELECTORS.prBranches);
  const row = inner && branches ? childWith(inner, branches) : null;
  const tabs = block?.nextElementSibling?.querySelector(SELECTORS.tablist)?.closest("nav");
  if (!block || !row || !tabs) return null;
  const list = tabs.parentElement?.querySelector(SELECTORS.tabPanel)?.firstElementChild;
  const progress = list?.querySelector(SELECTORS.progress);
  return { block, row, tabs, filters: list && progress ? childWith(list, progress) : null };
}

/** Where the buttons ↑ and ↓ go in the filter bar (spec R45, D57). */
export type ChangeNavPlace = {
  parent: Element;
  /** The element that comes after the buttons. */
  before: Element;
  /** True between Bitbucket's buttons Previous file and Next file (Load files: Individually). */
  between: boolean;
};

/**
 * The place of the buttons ↑ and ↓ in the filter bar of the Files changed tab
 * (spec R45, D57), found by structure, not by text (R10). The right group of
 * the bar is the first ancestor of the progress bar whose last child is a
 * button: the settings button. With "Load files: Individually", the group has
 * an element with two `[role="presentation"]` children around the buttons
 * Previous file and Next file; the place is between them. Without them, the
 * place is before the settings button. `own` is the element of the buttons,
 * which does not count as a child. Null while the tab has no filter bar.
 */
export function changeNavPlace(doc: Document, own?: Element): ChangeNavPlace | null {
  const progress = doc.querySelector(`[role="tabpanel"] ${SELECTORS.progress}`);
  let part: Element | null = progress;
  while (part?.parentElement && part.parentElement.lastElementChild?.tagName !== "BUTTON") {
    if (part.parentElement.matches('[role="tabpanel"]')) return null;
    part = part.parentElement;
  }
  const group = part?.parentElement;
  const settings = group?.lastElementChild;
  if (!group || !settings) return null;
  for (const child of Array.from(group.children)) {
    const wrappers = Array.from(child.children).filter((e) => e !== own);
    const fileButtons =
      wrappers.length === 2 && wrappers.every((w) => w.matches('[role="presentation"]') && w.querySelector("button:not([aria-haspopup])") !== null);
    if (fileButtons && wrappers[1]) return { parent: child, before: wrappers[1], between: true };
  }
  return { parent: group, before: settings, between: false };
}

/** The top modal dialog on the page, or null. */
export function openModal(doc: Document): HTMLElement | null {
  const modals = doc.querySelectorAll<HTMLElement>(SELECTORS.modal);
  return modals[modals.length - 1] ?? null;
}

/**
 * Bitbucket's open "View entire file" modal (spec R29): its body, and whether
 * its diff is side by side; null while the diff has not loaded.
 */
export function entireFileModal(doc: Document): { body: HTMLElement; menu: HTMLElement; sideBySide: boolean | null } | null {
  const modal = openModal(doc);
  const menu = modal?.querySelector<HTMLElement>(SELECTORS.entireFileMenu);
  const body = menu ? modal?.querySelector<HTMLElement>(SELECTORS.modalBody) : null;
  if (!menu || !body) return null;
  const grid = body.querySelector('[role="grid"]');
  return { body, menu, sideBySide: grid ? isSideBySideGrid(grid) : null };
}

/**
 * The value of "Whitespace changes" in a submitted form: true when Bitbucket
 * hides whitespace changes (the checkbox is cleared); null for another form
 * (spec R40, D51).
 */
export function savedIgnoreWhitespace(form: Element): boolean | null {
  const toggle = form.querySelector(SELECTORS.whitespaceToggle);
  return toggle instanceof HTMLInputElement ? !toggle.checked : null;
}

function keyList(doc: Document, keys: string[], template: Element | null): HTMLElement {
  const box = doc.createElement("div");
  if (template) box.className = template.className;
  keys.forEach((key, i) => {
    if (i > 0) box.append(doc.createElement("span"));
    const kbd = doc.createElement("kbd");
    kbd.textContent = key;
    box.append(kbd);
  });
  // Separators like Bitbucket's "Shift + r"; class names come from Bitbucket's own elements.
  const kbdClass = template?.querySelector("kbd")?.className ?? "";
  const plusClass = template?.querySelector("span")?.className ?? "";
  for (const kbd of Array.from(box.querySelectorAll("kbd"))) kbd.className = kbdClass;
  for (const span of Array.from(box.querySelectorAll("span"))) {
    span.className = plusClass;
    span.textContent = "+";
  }
  return box;
}

/**
 * Adds a section with the extension's keys to Bitbucket's keyboard shortcut
 * dialog, when `node` is in or contains that dialog (spec R24). The dialog is
 * found by its structure (a modal body with h5 + dl sections and kbd keys),
 * never by its text. The new section copies the classes of the last section.
 */
export function addShortcutHelp(node: Node, title: string, rows: ShortcutRow[]): boolean {
  if (node.nodeType !== Node.ELEMENT_NODE) return false;
  const el = node as Element;
  const body = el.closest(SELECTORS.dialogBody) ?? el.querySelector(SELECTORS.dialogBody);
  const last = body?.lastElementChild;
  if (!body || !last || body.querySelector(`[${HELP_MARK}]`) || !last.querySelector("h5") || !last.querySelector("dl kbd")) return false;

  const doc = body.ownerDocument;
  const section = last.cloneNode(false) as Element;
  section.setAttribute(HELP_MARK, "");
  const h5 = last.querySelector("h5")?.cloneNode(false) as Element;
  h5.textContent = title;
  const dl = last.querySelector("dl")?.cloneNode(false) as Element;
  const rowTemplate = last.querySelector("dl > div");
  for (const row of rows) {
    const item = (rowTemplate?.cloneNode(false) as Element | undefined) ?? doc.createElement("div");
    const dt = (rowTemplate?.querySelector("dt")?.cloneNode(false) as Element | undefined) ?? doc.createElement("dt");
    dt.textContent = row.action;
    const dd = (rowTemplate?.querySelector("dd")?.cloneNode(false) as Element | undefined) ?? doc.createElement("dd");
    dd.append(keyList(doc, row.keys, rowTemplate?.querySelector("dd > div") ?? null));
    item.append(dt, dd);
    dl.append(item);
  }
  section.append(h5, dl);
  body.append(section);
  return true;
}
