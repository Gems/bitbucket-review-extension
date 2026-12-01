import { describe, expect, it } from "vitest";
import { diffMarkdown } from "../src/markdown/blocks";
import { FILLER_LINE_CLASS, ROW_ADDED_CLASS, ROW_FILLER_CLASS, ROW_REMOVED_CLASS } from "../src/markdown/words";
import { countChanges } from "../src/ui/navigate";
import { applyLayout, buildRichView, buildSideBySide, SPLIT_VIEW_CLASS } from "../src/ui/side-by-side";
import { buildView, type ViewInput } from "../src/ui/views";
import OLD_SAMPLE from "../dev/sample-old.md?raw";
import NEW_SAMPLE from "../dev/sample-new.md?raw";
import { FILE, texts } from "./helpers";

const FENCE = "```";

function input(before: string, after: string): ViewInput {
  // The old file is read at the merge base, the new file at the source commit.
  return { ops: diffMarkdown(before, after), oldFile: { ...FILE, commit: "base000" }, newFile: FILE, banners: [] };
}

const split = (before: string, after: string) => buildSideBySide(input(before, after));

/** The rows of a side-by-side document, with list item rows inside their list. */
const rows = (root: Element) => Array.from(root.querySelectorAll<HTMLElement>(".brx-sbs-row"));
const side = (row: Element | undefined, which: "old" | "new") => row?.querySelector<HTMLElement>(`:scope > .brx-sbs-${which}, :scope > .brx-sbs-pair > .brx-sbs-${which}`);
const kind = (row: Element) => /brx-(?:block|li)-(\w+)/.exec(row.className)?.[1];
const clean = (s: string | null | undefined) => (s ?? "").replace(/\s+/g, " ").trim();

describe("side-by-side layout (R31)", () => {
  it("shows an equal block on both sides of one row", () => {
    const [row] = rows(split("Intro.\n", "Intro.\n"));
    expect(row?.className).toContain("brx-block-equal");
    expect(clean(side(row, "old")?.textContent)).toBe("Intro.");
    expect(clean(side(row, "new")?.textContent)).toBe("Intro.");
  });

  it("shows a removed block on the left and an empty right side", () => {
    const [, row] = rows(split("A.\n\nGone.\n", "A.\n"));
    expect(row && kind(row)).toBe("removed");
    expect(clean(side(row, "old")?.textContent)).toBe("Gone.");
    expect(side(row, "new")?.classList.contains("brx-sbs-empty")).toBe(true);
  });

  it("shows an added block on the right and an empty left side", () => {
    const [, row] = rows(split("A.\n", "A.\n\nNew.\n"));
    expect(row && kind(row)).toBe("added");
    expect(side(row, "old")?.classList.contains("brx-sbs-empty")).toBe(true);
    expect(clean(side(row, "new")?.textContent)).toBe("New.");
  });

  it("shows a modified block with removed words on the left and added words on the right", () => {
    const all = rows(split("The service runs in two regions.\n", "The service runs in three regions.\n"));
    expect(all).toHaveLength(1);
    const [row] = all;
    expect(row && kind(row)).toBe("modified");
    expect(texts(side(row, "old") as Element, "del")).toEqual(["two"]);
    expect(texts(side(row, "new") as Element, "ins")).toEqual(["three"]);
    expect(side(row, "old")?.querySelector("ins")).toBeNull();
    expect(side(row, "new")?.querySelector("del")).toBeNull();
  });

  it("keeps the old formatting of removed words on the left", () => {
    const [row] = rows(split("Use the **old** names here.\n", "Use the new names here.\n"));
    const old = side(row, "old");
    expect(old?.querySelector("strong del")?.textContent).toBe("old");
    expect(texts(side(row, "new") as Element, "ins")).toEqual(["new"]);
  });

  it("shows the notes of a modified block above both sides", () => {
    const [row] = rows(split("## Title\n", "### Title\n"));
    expect(row?.querySelector(":scope > .brx-notes .brx-note")).not.toBeNull();
  });

  it("aligns list items row by row and numbers each side by its own list", () => {
    const root = split("1. one\n2. two\n3. three\n", "1. one\n2. three\n3. four\n");
    const items = rows(root);
    expect(items.map(kind)).toEqual(["equal", "removed", "equal", "added"]);
    const numbers = (which: "old" | "new") => items.map((r) => side(r, which)?.querySelector("li")?.value ?? null);
    expect(numbers("old")).toEqual([1, 2, 3, null]);
    expect(numbers("new")).toEqual([1, null, 2, 3]);
    expect(texts(side(items[1], "old") as Element, "li")).toEqual(["two"]);
    expect(root.querySelector("li[class*='brx-li-']")).toBeNull();
  });

  it("marks the words of a changed list item on each side", () => {
    const items = rows(split("- keep\n- runs weekly\n", "- keep\n- runs daily\n"));
    expect(items.map(kind)).toEqual(["equal", "modified"]);
    expect(texts(side(items[1], "old") as Element, "del")).toEqual(["weekly"]);
    expect(texts(side(items[1], "new") as Element, "ins")).toEqual(["daily"]);
  });

  it("aligns table rows with filler rows on the other side", () => {
    const t = (body: string) => `| ID | Name |\n|---|---|\n${body}`;
    const [row, ...rest] = rows(split(t("| 1 | one |\n| 2 | two |\n| 3 | three |\n"), t("| 1 | one |\n| 3 | three |\n| 4 | four |\n")));
    expect(rest).toHaveLength(0);
    expect(row && kind(row)).toBe("modified");
    const bodyRows = (which: "old" | "new") => Array.from(side(row, which)?.querySelectorAll<HTMLTableRowElement>("tbody tr") ?? []);
    const cls = (r: Element) => (r.classList.contains(ROW_FILLER_CLASS) ? "filler" : r.classList.contains(ROW_REMOVED_CLASS) ? "removed" : r.classList.contains(ROW_ADDED_CLASS) ? "added" : "");
    expect(bodyRows("old").map(cls)).toEqual(["", "removed", "", "filler"]);
    expect(bodyRows("new").map(cls)).toEqual(["", "filler", "", "added"]);
    expect(bodyRows("new")[1]?.cells).toHaveLength(2);
    const pair = row?.querySelector<HTMLElement>(".brx-sbs-pair");
    expect(pair?.style.getPropertyValue("--brx-rows")).toBe("5");
    expect(pair?.style.getPropertyValue("--brx-cols")).toBe("2");
  });

  it("marks the words of a changed table row on each side", () => {
    const t = (cell: string) => `| ID | Text |\n|---|---|\n| 1 | ${cell} |\n`;
    const [row] = rows(split(t("one two three"), t("one two four")));
    expect(texts(side(row, "old") as Element, "del")).toEqual(["three"]);
    expect(texts(side(row, "new") as Element, "ins")).toEqual(["four"]);
  });

  it("shows a table with a new column as a removed row and an added row", () => {
    const all = rows(split("| a | b |\n|---|---|\n| 1 | 2 |\n", "| a | b | c |\n|---|---|---|\n| 1 | 2 | 3 |\n"));
    expect(all.map(kind)).toEqual(["removed", "added"]);
  });

  it("marks code lines per side and keeps unchanged lines on one row", () => {
    const [row] = rows(split(`${FENCE}\na\nb\nc\n${FENCE}\n`, `${FENCE}\na\nx\ny\nc\n${FENCE}\n`));
    const lines = (which: "old" | "new") =>
      Array.from(side(row, which)?.querySelectorAll(".brx-line") ?? [], (l) =>
        l.classList.contains(FILLER_LINE_CLASS) ? "~" : `${l.classList.contains("brx-del-line") ? "-" : l.classList.contains("brx-ins-line") ? "+" : ""}${l.textContent}`,
      );
    expect(lines("old")).toEqual(["a", "-b", "~", "c"]);
    expect(lines("new")).toEqual(["a", "+x", "+y", "c"]);
  });

  it("shows a changed front matter block as YAML on both sides", () => {
    const [row] = rows(split("---\ntitle: one\n---\n\nBody.\n", "---\ntitle: two\n---\n\nBody.\n"));
    expect(side(row, "old")?.querySelector("pre.brx-front-matter .brx-del-line")?.textContent).toBe("title: one");
    expect(side(row, "new")?.querySelector("pre.brx-front-matter .brx-ins-line")?.textContent).toBe("title: two");
  });

  it("counts the same changes as the unified layout (R22)", () => {
    const cases: Array<[string, string]> = [
      [OLD_SAMPLE, NEW_SAMPLE],
      ["- one\n- two\n", "1. one\n2. two\n"],
      ["| a | b |\n|---|---|\n| 1 | 2 |\n", "| a | b | c |\n|---|---|---|\n| 1 | 2 | 3 |\n"],
    ];
    for (const [before, after] of cases) {
      const unified = countChanges(buildView(input(before, after)).querySelector(".brx-doc") as Element);
      expect(unified.modified + unified.added + unified.removed).toBeGreaterThan(0);
      expect(countChanges(split(before, after))).toEqual(unified);
    }
  });
});

describe("applyLayout (R30)", () => {
  it("switches a view between the unified and the side-by-side document", () => {
    const view = buildRichView(input("The service runs in two regions.\n", "The service runs in three regions.\n"));
    const unified = view.querySelector(":scope > .brx-doc");
    const counts = view.querySelector(".brx-summary")?.textContent;

    applyLayout(view, "split");
    const sbs = view.querySelector(":scope > .brx-sbs");
    expect(sbs).not.toBeNull();
    expect(unified?.isConnected).toBe(false);
    expect(view.classList.contains(SPLIT_VIEW_CLASS)).toBe(true);
    expect(view.querySelector(".brx-summary")?.textContent).toBe(counts);

    applyLayout(view, "unified");
    expect(view.querySelector(":scope > .brx-doc")).toBe(unified);
    expect(view.classList.contains(SPLIT_VIEW_CLASS)).toBe(false);

    applyLayout(view, "split");
    expect(view.querySelector(":scope > .brx-sbs")).toBe(sbs);
  });

  it("leaves other nodes alone", () => {
    const p = document.createElement("p");
    applyLayout(p, "split");
    expect(p.outerHTML).toBe("<p></p>");
  });
});
