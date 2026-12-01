import { readFileSync } from "node:fs";
import { join } from "node:path";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { createApp } from "../src/app";
import { prHeader } from "../src/bitbucket/dom";
import { COMPACT_ATTR, createStickyHeader, MEASURE_ATTR, RESERVE_ATTR, SCROLLER_ATTR, STICKY_ATTR, SWITCH_ATTR } from "../src/ui/sticky-header";
import { DIFFSTAT_URL, fakeFetcher, json, MERGE_BASE_URL, PR_URL, prBody } from "./fakes";

// Vitest turns CSS imports into empty modules, so the styles are read from the file.
const STYLES = readFileSync(join(process.cwd(), "src/ui/styles.css"), "utf8");

// The PR page header as on Bitbucket (checked on 2026-11-26). The compact copy
// is filled, as while the header is out of view, and comes first in the page.
const PAGE = `
<div id="scroller" style="overflow-y: auto">
  <div id="block">
    <div><div data-testid="pr-header"><div>
      <nav aria-label="Breadcrumbs"></nav>
      <div><h1>Title</h1></div>
      <div id="row"><div><div id="branches" data-qa="pr-branches-and-state-styles"></div></div><button>Approve</button></div>
    </div></div></div>
    <div id="sticky-header-content" aria-hidden="true">
      <div><nav><div role="tablist"></div></nav><div><div data-testid="progress-bar"></div></div></div>
    </div>
  </div>
  <div><div>
    <nav id="tabs"><div role="tablist"><a role="tab" id="pull-request-tabs-1"></a></div></nav>
    <div role="tabpanel" id="pull-request-tabs-1-tab"><div>
      <div id="filters"><div><div role="progressbar" data-testid="progress-bar"></div></div></div>
      <div id="files"></div>
    </div></div>
  </div></div>
</div>`;

const byId = (id: string) => document.getElementById(id) as HTMLElement;

/** Gives elements the layout of the checked page: the row starts 84 px below the block top. */
function layout(sizes: Record<string, { top: number; height: number; left?: number; right?: number }>): void {
  for (const [id, rect] of Object.entries(sizes)) {
    vi.spyOn(byId(id), "getBoundingClientRect").mockReturnValue({ left: 0, right: 0, ...rect, bottom: rect.top + rect.height } as DOMRect);
  }
}

// The filter bar starts 16 px below the tabs, and the branches 16 px below the top of the row, as on Bitbucket.
const PAGE_LAYOUT = {
  block: { top: 0, height: 157 },
  row: { top: 84, height: 57 },
  branches: { top: 100, height: 21 },
  tabs: { top: 157, height: 32 },
  filters: { top: 205, height: 44 },
};

/**
 * The offsets of one state: block, tabs, filter bar, bottom; the view below the compact parts; the fill strips above
 * the tabs and the filter bar; and the place of the title line in the header block: top, left, right.
 */
const vars = () => {
  const style = document.documentElement.style;
  const get = (name: string) => style.getPropertyValue(name);
  const state = (prefix: string) => ["block-top", "tabs-top", "filters-top", "bottom"].map((n) => get(`--brx-${prefix}-${n}`));
  const title = ["top", "left", "right"].map((n) => get(`--brx-title-${n}`));
  return { full: state("full"), compact: state("compact"), view: get("--brx-sticky-view"), fill: get("--brx-fill"), title };
};

/** An element gets a scroll position that reads back what was set. */
function scrollable(element: Element, start = 0): { top: () => number } {
  let scrollTop = start;
  Object.defineProperty(element, "scrollTop", {
    configurable: true,
    get: () => scrollTop,
    set: (value: number) => {
      scrollTop = value;
    },
  });
  return { top: () => scrollTop };
}

/** The window, which scrolls instead of Bitbucket's container (R36), gets a view height and a scroll position. */
function scroller(clientHeight = 768): { scrollTo: (top: number) => void; top: () => number } {
  const root = document.documentElement;
  Object.defineProperty(root, "clientHeight", { configurable: true, value: clientHeight });
  const position = scrollable(document.scrollingElement ?? root);
  return {
    scrollTo(top: number) {
      (document.scrollingElement ?? root).scrollTop = top;
      document.dispatchEvent(new Event("scroll"));
    },
    top: position.top,
  };
}

const compact = () => document.documentElement.hasAttribute(COMPACT_ATTR);

/** The sticky headers of a test; each one is detached after the test, so its scroll listener does not act in the next one. */
const headers: ReturnType<typeof createStickyHeader>[] = [];
function header(): ReturnType<typeof createStickyHeader> {
  const created = createStickyHeader(document);
  headers.push(created);
  return created;
}

const marked = () => Array.from(document.querySelectorAll(`body [${STICKY_ATTR}]`), (e) => `${e.id}=${e.getAttribute(STICKY_ATTR)}`);

beforeEach(() => {
  document.body.innerHTML = PAGE;
});

afterEach(() => {
  for (const created of headers.splice(0)) created.detach();
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
  document.documentElement.removeAttribute(STICKY_ATTR);
  document.documentElement.removeAttribute(COMPACT_ATTR);
  document.documentElement.removeAttribute(RESERVE_ATTR);
  document.documentElement.removeAttribute(SWITCH_ATTR);
  document.documentElement.removeAttribute("style");
  for (const name of ["clientHeight", "scrollTop"]) Reflect.deleteProperty(document.documentElement, name);
  if (document.scrollingElement) Reflect.deleteProperty(document.scrollingElement, "scrollTop");
});

describe("prHeader (R34)", () => {
  it("finds the header block, its last row, the tabs, and the filter bar, not the compact copy", () => {
    const header = prHeader(document);
    expect(header?.block).toBe(byId("block"));
    expect(header?.row).toBe(byId("row"));
    expect(header?.tabs).toBe(byId("tabs"));
    expect(header?.filters).toBe(byId("filters"));
  });

  it("has no filter bar on a tab without the progress bar", () => {
    byId("filters").remove();
    expect(prHeader(document)?.filters).toBeNull();
  });

  it("is null while the header has no branches, and without the compact header", () => {
    document.querySelector('#block [data-qa="pr-branches-and-state-styles"]')?.remove();
    expect(prHeader(document)).toBeNull();
    document.body.innerHTML = PAGE;
    byId("sticky-header-content").remove();
    expect(prHeader(document)).toBeNull();
  });
});

describe("sticky header (R34)", () => {
  it("keeps the last row, the tabs, and the filter bar in view, one below the other, at their distances (D42)", () => {
    scroller();
    layout(PAGE_LAYOUT);
    header().update(prHeader(document));
    expect(marked()).toEqual(["block=block", "tabs=tabs", "filters=filters"]);
    expect(document.documentElement.hasAttribute(STICKY_ATTR)).toBe(true);
    // The filter bar stays 16 px below the tabs. The compact form hides the 66 px above its title line, which
    // ends at the branches; the fill strips cover the space between the tabs and the filter bar and these 66 px.
    expect(vars()).toEqual({
      full: ["0px", "157px", "205px", "249px"],
      compact: ["-66px", "91px", "139px", "183px"],
      view: "585px",
      fill: "82px",
      title: ["66px", "0px", "0px"],
    });
  });

  it("starts the offsets below Bitbucket's top bar, where its container starts (R36)", () => {
    scroller();
    layout({ ...PAGE_LAYOUT, scroller: { top: 56, height: 712 } });
    header().update(prHeader(document));
    expect(vars()).toEqual({
      full: ["56px", "213px", "261px", "305px"],
      compact: ["-10px", "147px", "195px", "239px"],
      view: "529px",
      fill: "82px",
      title: ["66px", "0px", "0px"],
    });
  });

  it("lets the window scroll instead of Bitbucket's container, from the same position, and back (R36)", () => {
    const view = scroller();
    const container = scrollable(byId("scroller"), 300);
    layout(PAGE_LAYOUT);
    const sticky = header();
    sticky.update(prHeader(document));
    expect(byId("scroller").hasAttribute(SCROLLER_ATTR)).toBe(true);
    expect(view.top()).toBe(300);
    view.scrollTo(700);
    // A part that Bitbucket renders again keeps the window scrolling.
    const tabs = byId("tabs");
    tabs.replaceWith(tabs.cloneNode(true));
    sticky.update(prHeader(document));
    expect(view.top()).toBe(700);
    sticky.detach();
    expect(byId("scroller").hasAttribute(SCROLLER_ATTR)).toBe(false);
    expect(container.top()).toBe(700);
  });

  it("ends below the tabs on a tab without the filter bar", () => {
    scroller();
    layout(PAGE_LAYOUT);
    byId("filters").remove();
    header().update(prHeader(document));
    expect(vars()).toEqual({
      full: ["0px", "157px", "189px", "189px"],
      compact: ["-66px", "91px", "123px", "123px"],
      view: "645px",
      fill: "66px",
      title: ["66px", "0px", "0px"],
    });
  });

  it("measures the parts at their places in the page, not at their sticky offsets (D42)", () => {
    const style = document.createElement("style");
    style.textContent = STYLES;
    document.head.append(style);
    try {
      scroller();
      // The page is scrolled and the header is compact: the tabs are stuck at 73 px. Bitbucket renders the
      // filter bar again after the Overview tab, and it sticks right below the tabs, at an offset of the
      // measurement without it. In the page, it is 16 px below the tabs.
      const measuring = () => document.documentElement.hasAttribute(MEASURE_ATTR);
      const place = (id: string, page: number, stuck: number, height: number) =>
        vi.spyOn(byId(id), "getBoundingClientRect").mockImplementation(() => {
          const top = measuring() ? page : stuck;
          return { top, height, bottom: top + height } as DOMRect;
        });
      place("block", -400, -84, 157);
      place("row", -316, 0, 57);
      place("branches", -300, 16, 21);
      place("tabs", -243, 73, 32);
      place("filters", -195, 105, 44);
      const sticky = header();
      sticky.update(prHeader(document));
      expect(vars().full).toEqual(["0px", "157px", "205px", "249px"]);
      expect(measuring()).toBe(false);
      // While measured, the parts are not sticky.
      document.documentElement.setAttribute(MEASURE_ATTR, "");
      expect(getComputedStyle(byId("tabs")).position).toBe("static");
      document.documentElement.removeAttribute(MEASURE_ATTR);
      expect(getComputedStyle(byId("tabs")).position).toBe("sticky");
      sticky.detach();
    } finally {
      style.remove();
    }
  });

  it("measures again when a part changes its size", () => {
    let resized = () => {};
    let disconnected = false;
    vi.stubGlobal(
      "ResizeObserver",
      class {
        constructor(callback: () => void) {
          resized = callback;
        }
        observe() {}
        disconnect() {
          disconnected = true;
        }
      },
    );
    layout(PAGE_LAYOUT);
    const sticky = header();
    sticky.update(prHeader(document));
    layout({ filters: { top: 205, height: 80 } });
    resized();
    expect(vars().compact[3]).toBe("219px");
    sticky.detach();
    expect(disconnected).toBe(true);
  });

  it("is compact only from a scroll by the part that the compact form hides, and becomes compact 32 px later (D42)", () => {
    vi.useFakeTimers();
    try {
      const { scrollTo } = scroller();
      layout(PAGE_LAYOUT);
      header().update(prHeader(document));
      const before = vars();
      const reserve = () => document.documentElement.hasAttribute(RESERVE_ATTR);
      // Each step waits for the end of a switch.
      const at = (top: number) => {
        scrollTo(top);
        vi.advanceTimersByTime(240);
      };
      // The compact form hides the 66 px above its title line.
      at(66);
      expect(compact()).toBe(false);
      at(98);
      expect([compact(), reserve()]).toEqual([true, true]);
      // From 66 px on, the tabs and the filter bar reach their compact offsets, so the header stays compact.
      at(66);
      expect(compact()).toBe(true);
      at(65);
      // Full again; the reserve of D39 holds until the page is back at its top.
      expect([compact(), reserve()]).toEqual([false, true]);
      at(0);
      expect(reserve()).toBe(false);
      // A switch changes only the attribute: a change of a variable on html would restyle the whole page.
      expect(vars()).toEqual(before);
    } finally {
      vi.useRealTimers();
    }
  });

  it("starts a switch back only at the end of the running switch, from the scroll position then (D42)", () => {
    vi.useFakeTimers();
    try {
      const { scrollTo } = scroller();
      layout(PAGE_LAYOUT);
      header().update(prHeader(document));
      scrollTo(300);
      expect(compact()).toBe(true);
      // Back to the top while the header becomes compact: it stays compact until the end of that switch.
      scrollTo(0);
      vi.advanceTimersByTime(239);
      expect(compact()).toBe(true);
      vi.advanceTimersByTime(1);
      expect(compact()).toBe(false);
      // Down and up again during a switch: at its end, the scroll position needs no switch.
      scrollTo(300);
      scrollTo(0);
      vi.advanceTimersByTime(240);
      expect(compact()).toBe(false);
    } finally {
      vi.useRealTimers();
    }
  });

  it("marks a switch of the state for a little longer than its animation (D42)", () => {
    vi.useFakeTimers();
    try {
      const { scrollTo } = scroller();
      layout(PAGE_LAYOUT);
      const sticky = header();
      sticky.update(prHeader(document));
      const switching = () => document.documentElement.hasAttribute(SWITCH_ATTR);
      expect(switching()).toBe(false);
      scrollTo(116);
      expect(switching()).toBe(true);
      vi.advanceTimersByTime(239);
      expect(switching()).toBe(true);
      vi.advanceTimersByTime(1);
      expect(switching()).toBe(false);
      scrollTo(0);
      expect(switching()).toBe(true);
      sticky.detach();
      expect(switching()).toBe(false);
    } finally {
      vi.useRealTimers();
    }
  });

  it("stays compact when Bitbucket renders a part again", () => {
    const { scrollTo } = scroller();
    layout({ ...PAGE_LAYOUT, filters: { top: 105, height: 44 } });
    const sticky = header();
    sticky.update(prHeader(document));
    scrollTo(300);
    const tabs = byId("tabs");
    tabs.replaceWith(tabs.cloneNode(true));
    sticky.update(prHeader(document));
    expect(compact()).toBe(true);
  });

  it("moves to a part that Bitbucket renders again", () => {
    layout(PAGE_LAYOUT);
    const sticky = header();
    sticky.update(prHeader(document));
    const tabs = byId("tabs");
    const copy = tabs.cloneNode(true) as HTMLElement;
    copy.removeAttribute(STICKY_ATTR);
    tabs.replaceWith(copy);
    sticky.update(prHeader(document));
    expect(copy.getAttribute(STICKY_ATTR)).toBe("tabs");
  });

  it("gives Bitbucket its compact header back without the parts", () => {
    layout(PAGE_LAYOUT);
    const sticky = header();
    sticky.update(prHeader(document));
    sticky.update(null);
    expect(marked()).toEqual([]);
    expect(document.documentElement.hasAttribute(STICKY_ATTR)).toBe(false);
    expect(byId("scroller").hasAttribute(SCROLLER_ATTR)).toBe(false);
    expect(vars()).toEqual({ full: ["", "", "", ""], compact: ["", "", "", ""], view: "", fill: "", title: ["", "", ""] });
  });

  it("turns off the vertical bounce of the window and lets it scroll instead of the container only while active (R35, R36)", () => {
    const style = document.createElement("style");
    style.textContent = STYLES;
    document.head.append(style);
    try {
      // jsdom does not compute overscroll-behavior or overflow from these rules, so the test checks that the rules match.
      const rules = Array.from(style.sheet?.cssRules ?? []).filter((r): r is CSSStyleRule => r instanceof CSSStyleRule);
      const bounce = rules.find((r) => r.style.getPropertyValue("overscroll-behavior-y") === "none");
      const plain = rules.find((r) => r.selectorText.includes(SCROLLER_ATTR));
      expect(bounce?.style.getPropertyValue("overscroll-behavior-x")).toBe("");
      expect(plain?.style.getPropertyValue("overflow")).toBe("visible");
      expect(plain?.style.getPropertyValue("height")).toBe("auto");
      expect(plain?.style.getPropertyValue("position")).toBe("relative");
      const matched = () => [
        ...[document.documentElement, document.body].map((e) => e.matches(bounce?.selectorText ?? "")),
        byId("scroller").matches(plain?.selectorText ?? ""),
      ];
      expect(matched()).toEqual([false, false, false]);
      const sticky = header();
      sticky.update(prHeader(document));
      expect(matched()).toEqual([true, true, true]);
      sticky.detach();
      expect(matched()).toEqual([false, false, false]);
    } finally {
      style.remove();
    }
  });

  it("moves the bottom of the header in an animation and then switches the form of the header block while its content does not show, only while active (D42)", () => {
    const style = document.createElement("style");
    style.textContent = STYLES;
    document.head.append(style);
    byId("files").innerHTML = '<section aria-expanded="true"></section><div><div data-qa="bk-file__header"></div></div>';
    try {
      // The tabs, the filter bar, the file tree, and the file headers move with the bottom of the header.
      const moving = () =>
        ["tabs", "filters"].map((id) => byId(id)).concat(Array.from(byId("files").querySelectorAll<HTMLElement>('section, [data-qa="bk-file__header"]')));
      const animated = () => moving().map((e) => getComputedStyle(e).transitionProperty.includes("top"));
      const block = () => {
        const s = getComputedStyle(byId("block"));
        return [s.transitionProperty, s.transitionDuration, s.transitionDelay];
      };
      expect(animated()).toEqual([false, false, false, false]);
      const sticky = header();
      sticky.update(prHeader(document));
      expect(animated()).toEqual([true, true, true, true]);
      // In both directions, the header block shows its new form when the bottom has moved.
      expect(block()).toEqual(["transform", "0s", "0.12s"]);
      document.documentElement.setAttribute(COMPACT_ATTR, "");
      expect(block()).toEqual(["transform", "0s", "0.12s"]);
      // Only while the header switches, the content of the header block fades, with another name in each
      // direction, and only while it becomes compact, the visible part of the header block follows the tabs.
      const cut = () => getComputedStyle(byId("block")).animationName;
      const fade = () => getComputedStyle(byId("block").firstElementChild as HTMLElement).animationName;
      expect([cut(), fade()]).toEqual(["none", "none"]);
      document.documentElement.setAttribute(SWITCH_ATTR, "");
      expect([cut(), fade()]).toEqual(["brx-block-collapse", "brx-block-fade-compact"]);
      document.documentElement.removeAttribute(COMPACT_ATTR);
      expect([cut(), fade()]).toEqual(["none", "brx-block-fade-full"]);
      document.documentElement.removeAttribute(SWITCH_ATTR);
      sticky.detach();
      expect(animated()).toEqual([false, false, false, false]);
      expect(block()[0]).not.toBe("transform");
    } finally {
      style.remove();
    }
  });

  it("fills the space above the tabs and the filter bar in the color of the header (D42)", () => {
    const style = document.createElement("style");
    style.textContent = STYLES;
    document.head.append(style);
    try {
      // jsdom does not compute pseudo-elements, so the test checks the rule and its selectors.
      const rule = Array.from(style.sheet?.cssRules ?? []).find(
        (r): r is CSSStyleRule => r instanceof CSSStyleRule && r.style.getPropertyValue("height") === "var(--brx-fill)",
      );
      expect(rule?.style.getPropertyValue("bottom")).toBe("100%");
      const owners = (rule?.selectorText ?? "").replace(/::before/g, "");
      expect(["block", "tabs", "filters"].map((id) => byId(id).matches(owners))).toEqual([false, false, false]);
      header().update(prHeader(document));
      expect(["block", "tabs", "filters"].map((id) => byId(id).matches(owners))).toEqual([false, true, true]);
    } finally {
      style.remove();
    }
  });

  it("shows the PR title in a smaller line above the last row of the compact form, as Bitbucket's compact copy (D47)", () => {
    const style = document.createElement("style");
    style.textContent = STYLES;
    document.head.append(style);
    try {
      scroller();
      layout({ ...PAGE_LAYOUT, block: { top: 0, height: 157, left: 20, right: 1480 }, row: { top: 84, height: 57, left: 40, right: 1460 } });
      const title = () => byId("block").getAttribute("data-brx-title");
      const h1 = document.querySelector("h1") as HTMLElement;
      // jsdom does not compute pseudo-elements, so the test checks the rules and their selectors.
      const rules = Array.from(style.sheet?.cssRules ?? []).filter((r): r is CSSStyleRule => r instanceof CSSStyleRule);
      const line = rules.find((r) => r.style.getPropertyValue("content") === "attr(data-brx-title)");
      const shown = rules.find((r) => r.selectorText.includes("data-brx-title") && r.style.getPropertyValue("visibility") === "visible");
      const owner = (rule?: CSSStyleRule) => byId("block").matches((rule?.selectorText ?? "").replace(/::after/g, ""));
      expect(line?.style.getPropertyValue("height")).toBe("34px");
      expect(line?.style.getPropertyValue("white-space")).toBe("nowrap");
      expect(line?.style.getPropertyValue("visibility")).toBe("hidden");
      const sticky = header();
      sticky.update(prHeader(document));
      expect(title()).toBe("Title");
      // The line starts where the compact form starts and has the left and right edges of the last row.
      expect(vars().title).toEqual(["66px", "20px", "20px"]);
      expect([owner(line), owner(shown)]).toEqual([true, false]);
      document.documentElement.setAttribute(COMPACT_ATTR, "");
      expect([owner(line), owner(shown)]).toEqual([true, true]);
      // A new title of the same parts; while the title is edited, the h1 has no text, and the last title stays.
      h1.textContent = "New title";
      sticky.update(prHeader(document));
      expect(title()).toBe("New title");
      h1.replaceChildren(document.createElement("input"));
      sticky.update(prHeader(document));
      expect(title()).toBe("New title");
      sticky.detach();
      expect(title()).toBeNull();
    } finally {
      style.remove();
    }
  });

  it("hides only the part above the last row of the compact form for a header without a title (D47)", () => {
    scroller();
    layout(PAGE_LAYOUT);
    document.querySelector("h1")?.remove();
    const sticky = header();
    sticky.update(prHeader(document));
    expect(byId("block").hasAttribute("data-brx-title")).toBe(false);
    expect(vars().compact).toEqual(["-84px", "73px", "121px", "165px"]);
    // The title comes later: the compact form gets its title line.
    byId("row").insertAdjacentHTML("beforebegin", "<div><h1>Title</h1></div>");
    sticky.update(prHeader(document));
    expect(vars().compact).toEqual(["-66px", "91px", "139px", "183px"]);
  });

  it("shows no focus ring around the panel of the PR tabs while the parts are sticky (D45)", () => {
    const style = document.createElement("style");
    // The ring of a focused panel, as the browser draws it.
    style.textContent = `[role="tabpanel"] { outline: 3px solid gray; }\n${STYLES}`;
    document.head.append(style);
    const panel = document.querySelector<HTMLElement>('[role="tabpanel"]');
    try {
      expect(panel && getComputedStyle(panel).outlineStyle).toBe("solid");
      header().update(prHeader(document));
      expect(panel && getComputedStyle(panel).outlineStyle).toBe("none");
    } finally {
      style.remove();
    }
  });

  it("shows the menus of the filter bar as subtle links only in the compact header (D43)", () => {
    const style = document.createElement("style");
    style.textContent = STYLES;
    document.head.append(style);
    // The filter bar as on Bitbucket (checked on 2026-11-26): the menus open a popup, the file arrows do not.
    byId("filters").insertAdjacentHTML(
      "afterbegin",
      '<div><div><button id="menu" aria-haspopup="true">All changes</button></div><div><button id="next">Next file</button></div></div>',
    );
    try {
      // jsdom does not resolve var(), so the test checks that the rule matches.
      const rule = Array.from(style.sheet?.cssRules ?? []).find(
        (r): r is CSSStyleRule => r instanceof CSSStyleRule && r.style.getPropertyValue("color").includes("--ds-text-subtle"),
      );
      // The buttons keep their height, so no box shrinks while the border fades.
      expect(rule?.style.getPropertyValue("height")).toBe("");
      const subtle = () => ["menu", "next"].map((id) => byId(id).matches(rule?.selectorText ?? ""));
      const sticky = header();
      sticky.update(prHeader(document));
      expect(subtle()).toEqual([false, false]);
      expect(getComputedStyle(byId("menu")).transitionProperty).toContain("border-color");
      document.documentElement.setAttribute(COMPACT_ATTR, "");
      expect(subtle()).toEqual([true, false]);
      sticky.detach();
      expect(subtle()).toEqual([false, false]);
    } finally {
      style.remove();
    }
  });

  it("hides Bitbucket's compact header, moves the file anchors, and keeps the view filled only while active", () => {
    const style = document.createElement("style");
    style.textContent = STYLES;
    document.head.append(style);
    // Bitbucket's scroll anchor of a file, 110 px above its card (checked on 2026-11-26).
    byId("files").innerHTML = '<div style="position: relative"><div id="chg-docs/a.md" style="position: absolute; top: -110px"></div><article></article></div>';
    scroller();
    layout(PAGE_LAYOUT);
    try {
      const display = () => getComputedStyle(byId("sticky-header-content")).display;
      const anchorTop = () => getComputedStyle(byId("chg-docs/a.md")).top;
      expect(display()).not.toBe("none");
      const sticky = header();
      sticky.update(prHeader(document));
      expect(display()).toBe("none");
      expect(getComputedStyle(byId("tabs")).position).toBe("sticky");
      // jsdom does not resolve var(), so only the change from Bitbucket's offset is checked.
      expect(anchorTop()).not.toBe("-110px");
      // The files area after the filter bar keeps the view filled only while the header is compact (D39).
      // jsdom does not compute min-height from var(), so the test checks that the rule matches.
      const rule = Array.from(style.sheet?.cssRules ?? []).find((r) => r instanceof CSSStyleRule && r.selectorText.includes(RESERVE_ATTR));
      const reserved = () => byId("files").matches((rule as CSSStyleRule).selectorText);
      expect(reserved()).toBe(false);
      document.documentElement.setAttribute(RESERVE_ATTR, "");
      expect(reserved()).toBe(true);
      sticky.detach();
      expect(reserved()).toBe(false);
      expect(display()).not.toBe("none");
      expect(anchorTop()).toBe("-110px");
    } finally {
      style.remove();
    }
  });
});

describe("app with the sticky header (R34)", () => {
  const routes = () => ({
    [PR_URL]: json(prBody()),
    [DIFFSTAT_URL]: json({ values: [] }),
    [MERGE_BASE_URL]: json({ hash: "base1" }),
  });

  it("makes the header sticky on a PR page and stops on other pages and on stop()", async () => {
    const location = { pathname: "/ws/repo/pull-requests/7/overview" };
    const app = createApp({ doc: document, location, api: fakeFetcher(routes()).api });
    await app.tick();
    expect(document.documentElement.hasAttribute(STICKY_ATTR)).toBe(true);
    location.pathname = "/ws/repo/src/main";
    await app.tick();
    expect(document.documentElement.hasAttribute(STICKY_ATTR)).toBe(false);
    location.pathname = "/ws/repo/pull-requests/7/diff";
    await app.tick();
    expect(marked()).toContain("filters=filters");
    app.stop();
    expect(marked()).toEqual([]);
    expect(document.documentElement.hasAttribute(STICKY_ATTR)).toBe(false);
  });

  it("scrolls to a new file only when its top is under the sticky parts or above the window (D39)", async () => {
    scroller();
    layout(PAGE_LAYOUT);
    // "Load files: Individually": one file wrapper, which starts with the card.
    byId("files").innerHTML = '<div id="wrapper"><div id="chg-docs/a.md"></div><article></article></div>';
    const anchor = byId("chg-docs/a.md");
    anchor.scrollIntoView = vi.fn();
    const location = { pathname: "/ws/repo/pull-requests/7/diff" };
    const app = createApp({ doc: document, location, api: fakeFetcher(routes()).api });
    await app.tick();
    // The new file starts below the sticky parts (their bottom is at 249 px), so the header keeps its state.
    layout({ wrapper: { top: 300, height: 400 } });
    anchor.id = "chg-docs/b.md";
    await app.tick();
    expect(anchor.scrollIntoView).not.toHaveBeenCalled();
    layout({ wrapper: { top: 100, height: 400 } });
    anchor.id = "chg-docs/c.md";
    await app.tick();
    expect(anchor.scrollIntoView).toHaveBeenCalledWith({ block: "start" });
    app.stop();
  });

  it("keeps the header and the file tree when Bitbucket scrolls the window to its top on a file switch (D44)", async () => {
    const view = scroller();
    layout(PAGE_LAYOUT);
    // "Load files: Individually": one file wrapper, which starts with the anchor and the card.
    byId("files").innerHTML = '<div id="wrapper"><div id="chg-docs/a.md"></div><article></article></div>';
    const scrollTo = vi.spyOn(window, "scrollTo").mockImplementation(((options: ScrollToOptions) => {
      (document.scrollingElement ?? document.documentElement).scrollTop = options.top ?? 0;
    }) as typeof window.scrollTo);
    const url = document.location.href;
    history.replaceState(null, "", "#chg-docs/a.md");
    const location = { pathname: "/ws/repo/pull-requests/7/diff" };
    const root = document.documentElement;
    Object.defineProperty(root, "scrollHeight", { configurable: true, value: 5000 });
    const app = createApp({ doc: document, location, api: fakeFetcher(routes()).api });
    app.start();
    await app.tick();
    try {
      view.scrollTo(500);
      // Bitbucket names the next file and starts its smooth scroll to the top; the old card is still shown.
      // Its anchor is 335 px above the window at the first step of that scroll, at 480 px.
      history.pushState(null, "", "#chg-docs/b.md");
      layout({ "chg-docs/a.md": { top: -335, height: 0 } });
      view.scrollTo(480);
      // The window goes to the top of the file below the sticky header; the step of one pixel ends the smooth scroll.
      expect(scrollTo.mock.calls.map(([options]) => options)).toEqual([
        { top: 146, behavior: "instant" },
        { top: 145, behavior: "instant" },
      ]);
      expect(view.top()).toBe(145);
      // A scroll of the user down stays as it is, also after a new file in the hash.
      view.scrollTo(600);
      history.pushState(null, "", "#chg-docs/c.md");
      view.scrollTo(900);
      expect(scrollTo).toHaveBeenCalledTimes(2);
    } finally {
      app.stop();
      history.replaceState(null, "", url);
      Reflect.deleteProperty(root, "scrollHeight");
    }
  });

  it("ends the smooth scroll of a file switch before its first frame with the Navigation API (D44)", async () => {
    const view = scroller();
    layout(PAGE_LAYOUT);
    byId("files").innerHTML = '<div id="wrapper"><div id="chg-docs/a.md"></div><article></article></div>';
    const scrollTo = vi.spyOn(window, "scrollTo").mockImplementation(((options: ScrollToOptions) => {
      (document.scrollingElement ?? document.documentElement).scrollTop = options.top ?? 0;
    }) as typeof window.scrollTo);
    const url = document.location.href;
    history.replaceState(null, "", "#chg-docs/a.md");
    const location = { pathname: "/ws/repo/pull-requests/7/diff" };
    const root = document.documentElement;
    // A short file: the reserve of D39 lets the window go only to the top of the file below the compact header.
    Object.defineProperty(root, "scrollHeight", { configurable: true, value: 768 + 145 });
    const navigation = new EventTarget();
    Object.defineProperty(window, "navigation", { configurable: true, value: navigation });
    const navigate = (to: string) =>
      navigation.dispatchEvent(Object.assign(new Event("navigate"), { destination: { url: new URL(to, url).href, sameDocument: true } }));
    const app = createApp({ doc: document, location, api: fakeFetcher(routes()).api });
    app.start();
    await app.tick();
    try {
      view.scrollTo(145);
      layout({ "chg-docs/a.md": { top: 0, height: 0 } });
      // Bitbucket has asked for its smooth scroll to the top and now pushes the next file.
      navigate("#chg-docs/b.md");
      // The window cannot go one pixel down, so the step goes one pixel up.
      expect(scrollTo.mock.calls.map(([options]) => options)).toEqual([
        { top: 144, behavior: "instant" },
        { top: 145, behavior: "instant" },
      ]);
      // The scroll event of the jump comes with the new file in the hash; the fallback does not jump again.
      history.pushState(null, "", "#chg-docs/b.md");
      view.scrollTo(145);
      // The same file, or a URL without a file, does not move the window.
      navigate("#chg-docs/b.md");
      navigate("/ws/repo/pull-requests/7/overview");
      expect(scrollTo).toHaveBeenCalledTimes(2);
    } finally {
      app.stop();
      history.replaceState(null, "", url);
      Reflect.deleteProperty(root, "scrollHeight");
      Reflect.deleteProperty(window, "navigation");
    }
  });
});
