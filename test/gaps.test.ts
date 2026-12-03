import { readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { diffMarkdown } from "../src/markdown/blocks";
import { applyLayout, buildRichView } from "../src/ui/side-by-side";
import { buildView, createViewTools } from "../src/ui/views";

/** Paragraphs "P0." to "P<n-1>."; the paragraphs with the given numbers end with "changed" in the new text. */
function texts(n: number, changed: number[]): [string, string] {
  const old = Array.from({ length: n }, (_, i) => `P${i}.`);
  const neu = old.map((p, i) => (changed.includes(i) ? `P${i} changed.` : p));
  return [`${old.join("\n\n")}\n`, `${neu.join("\n\n")}\n`];
}

function view([before, after]: [string, string]) {
  return buildView({ ops: diffMarkdown(before, after), oldFile: null, newFile: null, banners: [] });
}

const shown = (v: Element) =>
  Array.from(v.querySelectorAll(".brx-doc > .brx-block:not(.brx-collapsed)"), (b) => (b.textContent ?? "").replace(/\s+/g, " ").trim());
const gaps = (v: Element) =>
  Array.from(v.querySelectorAll(".brx-gap"), (g) => Array.from(g.querySelectorAll<HTMLButtonElement>("button"), (b) => `${b.dataset["expand"]}:${b.textContent}`));
const click = (el: Element | null | undefined, shiftKey = false) => el?.dispatchEvent(new MouseEvent("click", { bubbles: true, shiftKey }));
const gapButton = (v: Element, gap: number, expand: string) => v.querySelectorAll(".brx-gap")[gap]?.querySelector(`[data-expand="${expand}"]`);
/** The toggle Entire file of the buttons of `v` in the file header (R43, D55). */
const toggleOf = (v: Element) => createViewTools(document, () => v, { entire: true, nav: false, header: true }).root.querySelector(".brx-entire-button");

describe("collapsed unchanged blocks (R28)", () => {
  it("shows each change with one unchanged block around it and collapses the rest", () => {
    const v = view(texts(10, [5]));
    expect(shown(v)).toEqual(["P4.", "P5 changed.", "P6."]);
    expect(gaps(v)).toEqual([
      ["up:↑", "all:4 unchanged blocks"],
      ["down:↓", "all:3 unchanged blocks"],
    ]);
  });

  it("does not collapse a single unchanged block", () => {
    const v = view(texts(9, [2, 6]));
    expect(gaps(v)).toEqual([]);
    expect(shown(v)).toHaveLength(9);
  });

  it("keeps a changed list and the block before it", () => {
    const v = view(["P0.\n\nP1.\n\nP2.\n\nP3.\n\n- a\n- b\n", "P0.\n\nP1.\n\nP2.\n\nP3.\n\n- a\n- b changed\n"]);
    expect(shown(v)).toEqual(["P3.", "ab changed"]);
    expect(gaps(v)).toEqual([["up:↑", "all:3 unchanged blocks"]]);
  });

  it("shows three more blocks with ↓ and ↑, then the rest", () => {
    const v = view(texts(12, [0, 11]));
    expect(gaps(v)).toEqual([["down:↓", "up:↑", "all:8 unchanged blocks"]]);
    click(gapButton(v, 0, "down"));
    expect(shown(v).slice(0, 5)).toEqual(["P0 changed.", "P1.", "P2.", "P3.", "P4."]);
    expect(gaps(v)).toEqual([["down:↓", "up:↑", "all:5 unchanged blocks"]]);
    click(gapButton(v, 0, "up"));
    expect(shown(v).slice(-5)).toEqual(["P7.", "P8.", "P9.", "P10.", "P11 changed."]);
    expect(gaps(v)).toEqual([["down:↓", "up:↑", "all:2 unchanged blocks"]]);
    click(gapButton(v, 0, "down"));
    expect(gaps(v)).toEqual([]);
    expect(shown(v)).toHaveLength(12);
  });

  it("shows all blocks of a gap on Shift + click and on its label", () => {
    const shift = view(texts(12, [0, 11]));
    click(gapButton(shift, 0, "up"), true);
    expect(gaps(shift)).toEqual([]);
    const label = view(texts(12, [0, 11]));
    click(gapButton(label, 0, "all"));
    expect(shown(label)).toHaveLength(12);
  });

  it("collapses a file without visible changes into one gap", () => {
    const v = view(["A.\n\nB.\n\nC.\n", "A.\n\nB.\n\nC.\n"]);
    expect(gaps(v)).toEqual([["all:3 unchanged blocks"]]);
  });

  it("toggles the entire file (R29), with the toggle in the file header (R43)", () => {
    const v = view(texts(10, [5]));
    expect(v.querySelector(".brx-entire-button")).toBeNull();
    const toggle = toggleOf(v);
    click(toggle);
    expect(toggle?.getAttribute("aria-pressed")).toBe("true");
    expect(v.hasAttribute("data-brx-entire")).toBe(true);
    expect(gaps(v)).toEqual([]);
    expect(shown(v)).toHaveLength(10);
    click(toggle);
    expect(toggle?.getAttribute("aria-pressed")).toBe("false");
    expect(shown(v)).toEqual(["P4.", "P5 changed.", "P6."]);
  });
});

describe("collapsed unchanged rows side by side (R28, R30)", () => {
  function richView([before, after]: [string, string]) {
    return buildRichView({ ops: diffMarkdown(before, after), oldFile: null, newFile: null, banners: [] });
  }
  const rows = (v: Element) =>
    Array.from(v.querySelectorAll(".brx-doc > :not(.brx-collapsed):not(.brx-gap)"), (r) => (r.textContent ?? "").replace(/\s+/g, ""));

  it("collapses unchanged rows like unified blocks", () => {
    const v = richView(texts(10, [5]));
    applyLayout(v, "split");
    expect(v.querySelector(".brx-doc")?.classList.contains("brx-sbs")).toBe(true);
    expect(rows(v)).toEqual(["P4.P4.", "P5.P5changed.", "P6.P6."]);
    expect(gaps(v)).toEqual([
      ["up:↑", "all:4 unchanged blocks"],
      ["down:↓", "all:3 unchanged blocks"],
    ]);
    click(gapButton(v, 1, "down"));
    expect(gaps(v)).toEqual([["up:↑", "all:4 unchanged blocks"]]);
  });

  it("hides collapsed rows with the extension's styles", () => {
    // Vitest turns CSS imports into empty modules, so the styles are read from the file.
    const style = document.createElement("style");
    style.textContent = readFileSync(join(process.cwd(), "src/ui/styles.css"), "utf8");
    document.head.append(style);
    const v = richView(texts(10, [5]));
    document.body.append(v);
    try {
      applyLayout(v, "split");
      const display = (selector: string) => Array.from(v.querySelectorAll(selector), (e) => getComputedStyle(e).display);
      expect(new Set(display(".brx-doc > .brx-collapsed"))).toEqual(new Set(["none"]));
      expect(display(".brx-doc > .brx-sbs-row:not(.brx-collapsed)")).toEqual(["grid", "grid", "grid"]);
    } finally {
      v.remove();
      style.remove();
    }
  });

  it("keeps a changed list group visible", () => {
    const v = richView(["P0.\n\nP1.\n\nP2.\n\nP3.\n\n- a\n- b\n", "P0.\n\nP1.\n\nP2.\n\nP3.\n\n- a\n- b changed\n"]);
    applyLayout(v, "split");
    expect(rows(v)).toEqual(["P3.P3.", "aabbchanged"]);
  });

  it("keeps the entire-file state when the layout changes (R29)", () => {
    const v = richView(texts(10, [5]));
    const toggle = toggleOf(v);
    click(toggle);
    applyLayout(v, "split");
    expect(gaps(v)).toEqual([]);
    expect(rows(v)).toHaveLength(10);
    click(toggle);
    expect(rows(v)).toHaveLength(3);
    applyLayout(v, "unified");
    expect(shown(v)).toEqual(["P4.", "P5 changed.", "P6."]);
  });
});
