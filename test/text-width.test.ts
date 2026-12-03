import { readFileSync } from "node:fs";
import { join } from "node:path";
import { afterEach, describe, expect, it, vi } from "vitest";
import { diffMarkdown } from "../src/markdown/blocks";
import { applyLayout, buildRichView } from "../src/ui/side-by-side";
import {
  applyTextWidth,
  CELL_CLASS,
  LIST_TEXT_CLASS,
  nextTextWidth,
  parseTextWidth,
  TEXT_WIDTH_EVENT,
  TEXT_WIDTH_PROPERTY,
  TEXT_WIDTHS,
  textWidthOf,
  textWidthPx,
  WIDTH_BUTTON_CLASS,
  wrapForTextWidth,
  type TextWidth,
} from "../src/ui/text-width";
import { FILE, render } from "./helpers";

const FENCE = "```";
const STYLES = readFileSync(join(process.cwd(), "src/ui/styles.css"), "utf8");

function richView(before: string, after: string): HTMLElement {
  return buildRichView({ ops: diffMarkdown(before, after), oldFile: { ...FILE, commit: "base000" }, newFile: FILE, banners: [] });
}

/** A rendered Markdown text with the wrappers, in a document element. */
function wrapped(markdown: string): HTMLElement {
  const box = document.createElement("div");
  box.append(render(markdown));
  wrapForTextWidth(box);
  return box;
}

const buttons = (root: ParentNode) => Array.from(root.querySelectorAll<HTMLButtonElement>(`.${WIDTH_BUTTON_CLASS}`));

afterEach(() => applyTextWidth(document, null));

describe("text width steps (R41, D53)", () => {
  it("R41: goes one step at a time without a known room", () => {
    const down: TextWidth[] = [];
    for (let w: TextWidth = null, i = 0; i < 6; i++) down.push((w = nextTextWidth(w, -1)));
    expect(down).toEqual([140, 120, 100, 85, 70, 70]);
    const up: TextWidth[] = [];
    for (let w: TextWidth = 70, i = 0; i < 6; i++) up.push((w = nextTextWidth(w, 1)));
    expect(up).toEqual([85, 100, 120, 140, null, null]);
  });

  it("R41: skips the steps that are not narrower than the room for text", () => {
    const room = 700; // 100 characters are 666 px, 120 characters are 799 px.
    expect(nextTextWidth(null, -1, room)).toBe(100);
    expect(nextTextWidth(140, -1, room)).toBe(100);
    expect(nextTextWidth(100, -1, room)).toBe(85);
    expect(nextTextWidth(85, 1, room)).toBe(100);
    expect(nextTextWidth(100, 1, room)).toBeNull();
  });

  it("R41: goes to the narrowest step when no step is narrower than the room", () => {
    expect(nextTextWidth(null, -1, 300)).toBe(70);
    expect(nextTextWidth(120, -1, 300)).toBe(70);
    expect(nextTextWidth(70, 1, 300)).toBeNull();
  });

  it("D53: a step is its count of characters × 6.66 px", () => {
    expect(TEXT_WIDTHS.map(textWidthPx)).toEqual([466, 566, 666, 799, 932]);
  });

  it("R41: a saved value counts only when it is a step", () => {
    expect(parseTextWidth(85)).toBe(85);
    expect(parseTextWidth(86)).toBeNull();
    expect(parseTextWidth("85")).toBeNull();
    expect(parseTextWidth(undefined)).toBeNull();
  });

  it("D53: sets the width on html and removes it for full width", () => {
    applyTextWidth(document, 100);
    expect(document.documentElement.style.getPropertyValue(TEXT_WIDTH_PROPERTY)).toBe("666px");
    expect(textWidthOf(document)).toBe(100);
    applyTextWidth(document, null);
    expect(document.documentElement.hasAttribute("style")).toBe(false);
    expect(textWidthOf(document)).toBeNull();
  });
});

describe("text width wrappers (R41, D53)", () => {
  it("D53: wraps the text of a tight item and leaves its nested list and code block", () => {
    const box = wrapped(`- step **one**\n  ${FENCE}\n  make\n  ${FENCE}\n  - nested\n`);
    const outer = box.querySelector("li") as HTMLLIElement;
    expect(Array.from(outer.children, (c) => c.tagName)).toEqual(["DIV", "PRE", "UL"]);
    expect(outer.firstElementChild?.className).toBe(LIST_TEXT_CLASS);
    expect(outer.firstElementChild?.innerHTML).toBe("step <strong>one</strong>");
    expect(box.querySelector("ul ul li > .brx-li-text")?.textContent).toBe("nested");
  });

  it("D53: a loose item keeps its paragraphs without a wrapper", () => {
    const box = wrapped("- one\n\n- two\n");
    expect(box.querySelector(`.${LIST_TEXT_CLASS}`)).toBeNull();
    expect(box.querySelectorAll("li > p")).toHaveLength(2);
  });

  it("D53: a task item keeps its marker in the text", () => {
    const box = wrapped("- [x] done\n");
    expect(box.querySelector(`.${LIST_TEXT_CLASS} > .brx-task`)).not.toBeNull();
  });

  it("D53: wraps each non-empty table cell once", () => {
    const box = wrapped("| a | b |\n|---|---|\n| one `two` |  |\n");
    const cells = Array.from(box.querySelectorAll("th, td"));
    expect(cells.map((c) => c.firstElementChild?.className ?? null)).toEqual([CELL_CLASS, CELL_CLASS, CELL_CLASS, null]);
    expect(box.querySelector(`td > .${CELL_CLASS}`)?.innerHTML).toBe("one <code>two</code>");
  });

  it("D53: in the view, marks and notes stay where they were, and filler cells stay empty", () => {
    const v = richView("- one two three four\n", "- one two three five\n  - new\n");
    const li = v.querySelector(".brx-doc > .brx-block li.brx-li-modified") as HTMLLIElement;
    expect(li.querySelector(`:scope > .${LIST_TEXT_CLASS} ins`)).not.toBeNull();
    const t = (rows: string) => `| a | b |\n|---|---|\n| 1 | one two three |\n${rows}`;
    const table = richView(t(""), t("| 2 | four five six |\n"));
    applyLayout(table, "split");
    const filler = table.querySelector(".brx-sbs-old tr.brx-tr-filler") as HTMLTableRowElement;
    expect(Array.from(filler.cells, (c) => c.childNodes.length)).toEqual([0, 0]);
    expect(table.querySelectorAll(`.brx-sbs-new td > .${CELL_CLASS}`).length).toBeGreaterThan(0);
  });

  it("D53: the side-by-side document wraps its list text too", () => {
    const v = richView("- one\n- two\n", "- one\n- two more\n");
    applyLayout(v, "split");
    expect(v.querySelectorAll(`.brx-sbs .brx-sbs-new li > .${LIST_TEXT_CLASS}`)).toHaveLength(2);
    expect(v.querySelectorAll(`.brx-sbs .brx-sbs-old li > .${LIST_TEXT_CLASS}`)).toHaveLength(2);
  });
});

describe("text width styles (R41, D53)", () => {
  function styled(markdown: string): { root: HTMLElement; done: () => void } {
    const style = document.createElement("style");
    style.textContent = STYLES;
    document.head.append(style);
    const root = document.createElement("div");
    root.className = "brx-view";
    const doc = document.createElement("div");
    doc.className = "brx-doc";
    doc.append(wrapped(markdown));
    root.append(doc);
    document.body.append(root);
    return {
      root,
      done: () => {
        root.remove();
        style.remove();
      },
    };
  }

  it("R41: limits headings, paragraphs, and list text, and not tables, code, list items, or images", () => {
    applyTextWidth(document, 85);
    const { root, done } = styled(`# Title\n\nText.\n\n- item\n\n${FENCE}\ncode\n${FENCE}\n\n| a |\n|---|\n| b |\n\n![x](x.png)\n`);
    try {
      const max = (selector: string) => getComputedStyle(root.querySelector(selector) as Element).maxWidth;
      expect(max("h1")).toBe("566px");
      expect(max("p")).toBe("566px");
      expect(max(`.${LIST_TEXT_CLASS}`)).toBe("566px");
      expect(max(`td > .${CELL_CLASS}`)).toBe("566px");
      for (const selector of ["li", "pre", "table", "td", "p:has(img)"]) expect(max(selector), selector).toBe("none");
    } finally {
      done();
    }
  });

  it("R41: full width limits nothing, and a cell with its own width has no limit", () => {
    const { root, done } = styled("Text.\n\n<table><tr><td width=\"900\">wide</td><td>b</td></tr></table>\n");
    try {
      expect(getComputedStyle(root.querySelector("p") as Element).maxWidth).toBe("none");
      applyTextWidth(document, 70);
      const cells = Array.from(root.querySelectorAll(`.${CELL_CLASS}`), (c) => getComputedStyle(c).maxWidth);
      expect(cells).toEqual(["none", "466px"]);
    } finally {
      done();
    }
  });
});

describe("text width buttons (R41)", () => {
  it("R41: the top row has Narrower text and Wider text before Entire file", () => {
    const v = richView("a\n", "b\n");
    const row = v.querySelector(".brx-banners") as Element;
    const group = row.querySelector(".brx-width") as Element;
    expect(group.nextElementSibling?.classList.contains("brx-entire-button")).toBe(true);
    expect(buttons(v).map((b) => b.getAttribute("aria-label"))).toEqual(["Narrower text", "Wider text"]);
    expect(buttons(v).map((b) => [b.disabled, b.title])).toEqual([
      [false, "Narrower text (now: full width)"],
      [true, "Wider text (now: full width)"],
    ]);
  });

  it("R41: a new view starts with the width of the page", () => {
    applyTextWidth(document, 70);
    const v = richView("a\n", "b\n");
    expect(buttons(v).map((b) => [b.disabled, b.title])).toEqual([
      [true, "Narrower text (now: 70 characters per line)"],
      [false, "Wider text (now: 70 characters per line)"],
    ]);
  });

  it("R41: a click sets the width of the page, updates the buttons of all views, and sends the event", () => {
    const a = richView("a\n", "b\n");
    const b = richView("c\n", "d\n");
    document.body.append(a, b);
    const events = vi.fn();
    document.addEventListener(TEXT_WIDTH_EVENT, events);
    try {
      buttons(a)[0]?.click();
      expect(textWidthOf(document)).toBe(140);
      expect(events).toHaveBeenCalledTimes(1);
      expect(buttons(b).map((x) => x.title)).toEqual(["Narrower text (now: 140 characters per line)", "Wider text (now: 140 characters per line)"]);
      expect(buttons(b)[1]?.disabled).toBe(false);
      buttons(b)[1]?.click();
      expect(textWidthOf(document)).toBeNull();
      expect(events).toHaveBeenCalledTimes(2);
    } finally {
      document.removeEventListener(TEXT_WIDTH_EVENT, events);
      a.remove();
      b.remove();
    }
  });

  it("R41: a click skips the steps that the room of the view does not show, also side by side", () => {
    const v = richView("a\n", "b\n");
    document.body.append(v);
    const body = v.querySelector(".brx-doc") as HTMLElement;
    const width = vi.spyOn(body, "clientWidth", "get").mockReturnValue(723); // 700 px for text
    try {
      buttons(v)[0]?.click();
      expect(textWidthOf(document)).toBe(100);
      applyTextWidth(document, null);
      applyLayout(v, "split");
      const split = v.querySelector(".brx-doc") as HTMLElement;
      vi.spyOn(split, "clientWidth", "get").mockReturnValue(1442); // a side has 700 px for text
      buttons(v)[0]?.click();
      expect(textWidthOf(document)).toBe(100);
    } finally {
      width.mockRestore();
      v.remove();
    }
  });
});
