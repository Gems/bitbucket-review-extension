// Sticky PR header (spec R34, D38). Bitbucket fills a fixed compact copy of
// the PR header when the header has scrolled out of view, and the swap shakes
// the page. Instead, Bitbucket's own header row, tabs, and filter bar stay in
// view with `position: sticky`, and styles.css hides the copy.
import { type PrHeader, SELECTORS } from "../bitbucket/dom";

/** Marks the sticky parts. On the element html, it turns on the rules of styles.css. */
export const STICKY_ATTR = "data-brx-sticky";
/** On the element html while the header is compact: only the last row of the header block shows (D42). */
export const COMPACT_ATTR = "data-brx-compact";
/** On the element html from the time the header becomes compact until the page is back at its top (D39). */
export const RESERVE_ATTR = "data-brx-reserve";
/**
 * Marks Bitbucket's scroll container of the page. styles.css makes it a
 * plain block, so the window scrolls instead (R36, D41).
 */
export const SCROLLER_ATTR = "data-brx-scroller";
/** On the element html while the parts are measured: styles.css puts them at their places in the page (D42). */
export const MEASURE_ATTR = "data-brx-measure";
/**
 * On the element html while the header switches between its states: styles.css fades the content of the header
 * block and, while the header becomes compact, cuts the header block at the tabs (D42).
 */
export const SWITCH_ATTR = "data-brx-switch";
/** A little longer than the animation of a switch in styles.css (200 ms). */
const SWITCH_MS = 240;
/** On the header block: the PR title, which the compact form shows in a smaller line above the branches (D47). */
export const TITLE_ATTR = "data-brx-title";
/**
 * The height of the title line of the compact form: 8 px above the title, a line of 20 px, and 6 px to the
 * branches, as in Bitbucket's compact copy. styles.css has the same values (D47).
 */
const TITLE_HEIGHT = 34;

/**
 * The offsets of the parts from the top of the window, for the full and the
 * compact header, the height of the view below the compact parts, the
 * height of the strips that fill the space above the tabs and the filter
 * bar, and the place of the title line in the header block; styles.css
 * reads them. They change only with the sizes of the parts: a
 * change of a custom property on html restyles the whole page, so a switch
 * of the state changes only the attribute COMPACT_ATTR (D42).
 */
const VARS = [
  "--brx-full-block-top",
  "--brx-full-tabs-top",
  "--brx-full-filters-top",
  "--brx-full-bottom",
  "--brx-compact-block-top",
  "--brx-compact-tabs-top",
  "--brx-compact-filters-top",
  "--brx-compact-bottom",
  "--brx-sticky-view",
  "--brx-fill",
  "--brx-title-top",
  "--brx-title-left",
  "--brx-title-right",
] as const;

/** The scroll distance in pixels between the switch to the compact header and the switch back (D42). */
const HYSTERESIS = 32;

const parts = (h: PrHeader): [HTMLElement | null, string][] => [
  [h.block, "block"],
  [h.tabs, "tabs"],
  [h.filters, "filters"],
];

const same = (a: PrHeader, b: PrHeader) => a.block === b.block && a.row === b.row && a.tabs === b.tabs && a.filters === b.filters;

/** The nearest ancestor that scrolls; Bitbucket's page scrolls in a container, not in the window. */
function scrollParent(element: HTMLElement): HTMLElement {
  const view = element.ownerDocument.defaultView;
  for (let e = element.parentElement; e; e = e.parentElement) {
    if (/^(auto|scroll|overlay)$/.test(view?.getComputedStyle(e).overflowY ?? "")) return e;
  }
  return element.ownerDocument.documentElement;
}

export function createStickyHeader(doc: Document) {
  const root = doc.documentElement;
  const win = doc.defaultView;
  const scroller = (): Element => doc.scrollingElement ?? root;
  let shown: PrHeader | null = null;
  // Bitbucket's scroll container while styles.css makes it a plain block; null when the window scrolls anyway.
  let container: HTMLElement | null = null;
  let observer: ResizeObserver | null = null;
  // Scroll positions where the header becomes compact and full again, and the bottom of the parts in both states.
  let collapseAt = 0;
  let expandAt = 0;
  let fullBottom = 0;
  let compactBottom = 0;
  let switching: ReturnType<typeof setTimeout> | undefined;

  const compact = () => root.hasAttribute(COMPACT_ATTR);

  /**
   * Full header: the whole header block, the tabs, and the filter bar stay at
   * the top. Compact header: only the last row of the header block shows,
   * below a smaller line with the PR title (D47), and the tabs and the filter
   * bar move up below it. The parts keep their sizes and their distances from
   * each other in both states, so the header changes only its height. File
   * headers and the file tree stick below the filter bar. All offsets start
   * below Bitbucket's top bar, where the container starts. styles.css
   * animates a switch between the two states (D42).
   */
  function measure(): void {
    if (!shown) return;
    const inset = container ? container.getBoundingClientRect().top + scroller().scrollTop : 0;
    // A stuck part is at its sticky offset, which comes from an earlier measurement; for example, the
    // filter bar that Bitbucket renders again after the Overview tab. The parts are measured at their
    // places in the page. This changes no layout, and the computed `top` stays, so nothing animates.
    root.setAttribute(MEASURE_ATTR, "");
    const block = shown.block.getBoundingClientRect();
    const tabs = shown.tabs.getBoundingClientRect();
    const filters = shown.filters?.getBoundingClientRect();
    const row = shown.row.getBoundingClientRect();
    const branches = shown.row.querySelector(SELECTORS.prBranches)?.getBoundingClientRect() ?? row;
    root.removeAttribute(MEASURE_ATTR);
    // The compact form hides the part of the header block above the title line, or above the last row without a title.
    const above = shown.block.hasAttribute(TITLE_ATTR) ? Math.max(0, branches.top - block.top - TITLE_HEIGHT) : row.top - block.top;
    const tabsTop = inset + block.height;
    // The filter bar keeps its distance from the tabs; a strip of styles.css fills the space between them.
    const gap = filters ? filters.top - tabs.bottom : 0;
    const filtersTop = tabsTop + tabs.height + gap;
    fullBottom = filtersTop + (filters?.height ?? 0);
    compactBottom = fullBottom - above;
    collapseAt = Math.max(1, above + HYSTERESIS);
    expandAt = above - 1;
    const full = [inset, tabsTop, filtersTop, fullBottom];
    const title = [above, row.left - block.left, block.right - row.right];
    const values = [...full, ...full.map((value) => value - above), Math.max(0, root.clientHeight - compactBottom), above + gap, ...title];
    VARS.forEach((name, i) => root.style.setProperty(name, `${values[i]}px`));
  }

  /**
   * Copies the PR title to the header block for the compact form (D47). While
   * the title is edited, the h1 holds a field and no text, and the last title
   * stays. Returns true when the block gets its first title: the compact form
   * then changes its height.
   */
  function copyTitle(): boolean {
    if (!shown) return false;
    const text = shown.block.querySelector(SELECTORS.prTitle)?.textContent?.trim();
    const last = shown.block.getAttribute(TITLE_ATTR);
    if (!text || text === last) return false;
    shown.block.setAttribute(TITLE_ATTR, text);
    return last === null;
  }

  /**
   * The header is compact only while the page has scrolled by at least the
   * height of the part that the compact form hides: from there on, the tabs, the
   * filter bar, and the file headers reach their compact offsets, and the
   * compact header does not move with the page. It becomes compact
   * HYSTERESIS pixels later, so a small scroll back and forth does not switch
   * it (D42). The reserve of D39 holds from the compact state until the page
   * is back at its top, so a shorter file does not pull the page back to the
   * full header.
   *
   * A switch runs to its end before the next one starts, and then the scroll
   * position is checked again. A switch back during the animation would turn
   * the transitions of the parts around in a shorter time, but start the cut
   * of the header block again (styles.css), so the header block would cover
   * the tabs until the end of the cut.
   */
  function onScroll(): void {
    if (!shown || switching !== undefined) return;
    const top = scroller().scrollTop;
    if (!compact() && top >= collapseAt) setCompact(true);
    else if (compact() && top <= expandAt) setCompact(false);
    if (top <= 0) root.removeAttribute(RESERVE_ATTR);
  }

  function setCompact(on: boolean): void {
    root.toggleAttribute(COMPACT_ATTR, on);
    if (on) root.setAttribute(RESERVE_ATTR, "");
    root.setAttribute(SWITCH_ATTR, "");
    switching = setTimeout(() => {
      switching = undefined;
      root.removeAttribute(SWITCH_ATTR);
      onScroll();
    }, SWITCH_MS);
  }

  /** The window takes over the scroll position of Bitbucket's container (D41). */
  function takeContainer(block: HTMLElement): void {
    const found = scrollParent(block);
    if (found === root || found === doc.body) return;
    const top = found.scrollTop;
    container = found;
    found.setAttribute(SCROLLER_ATTR, "");
    scroller().scrollTop = top;
  }

  /** Bitbucket's container scrolls again, from the scroll position of the window. */
  function releaseContainer(): void {
    if (!container) return;
    const top = scroller().scrollTop;
    container.removeAttribute(SCROLLER_ATTR);
    if (container.isConnected) container.scrollTop = top;
    container = null;
  }

  /** Removes the marks from the parts; the state and the offsets on html stay, so nothing moves or animates. */
  function unmarkParts(): void {
    observer?.disconnect();
    observer = null;
    if (shown) for (const [element] of parts(shown)) element?.removeAttribute(STICKY_ATTR);
    shown?.block.removeAttribute(TITLE_ATTR);
    shown = null;
  }

  /** Keeps the parts of `header` sticky; with null, Bitbucket's own compact header comes back. */
  function update(header: PrHeader | null): void {
    if (header && shown && same(header, shown)) {
      // A change of the title does not render the parts again.
      if (copyTitle()) measure();
      return;
    }
    if (!header) return detach();
    unmarkParts();
    // A part that Bitbucket renders again keeps the window scrolling.
    if (!container?.isConnected || !container.contains(header.block)) {
      releaseContainer();
      takeContainer(header.block);
    }
    shown = header;
    for (const [element, name] of parts(header)) element?.setAttribute(STICKY_ATTR, name);
    copyTitle();
    measure();
    root.setAttribute(STICKY_ATTR, "");
    onScroll();
    // Capture phase: scroll events do not bubble. A second add of the same listener does nothing.
    doc.addEventListener("scroll", onScroll, { capture: true, passive: true });
    win?.addEventListener("resize", measure);
    if (typeof ResizeObserver === "undefined") return;
    observer = new ResizeObserver(measure);
    for (const element of [header.block, header.row, header.tabs, header.filters]) if (element) observer.observe(element);
  }

  function detach(): void {
    doc.removeEventListener("scroll", onScroll, { capture: true });
    win?.removeEventListener("resize", measure);
    unmarkParts();
    root.removeAttribute(STICKY_ATTR);
    root.removeAttribute(COMPACT_ATTR);
    root.removeAttribute(RESERVE_ATTR);
    clearTimeout(switching);
    switching = undefined;
    root.removeAttribute(SWITCH_ATTR);
    for (const name of VARS) root.style.removeProperty(name);
    releaseContainer();
  }

  /** The bottom of the sticky parts in the window, in the current state; null while they are not sticky. */
  function bottomInView(): number | null {
    if (!shown) return null;
    return compact() ? compactBottom : fullBottom;
  }

  return { update, detach, bottomInView };
}
