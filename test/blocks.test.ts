import { describe, expect, it } from "vitest";
import type { Tokens } from "marked";
import { diffMarkdown, FRONT_MATTER, lex, MIN_WORD_SIMILARITY, similarity, type BlockOp } from "../src/markdown/blocks";
import { renderTokens } from "../src/markdown/render";
import { FILE } from "./helpers";

const kinds = (ops: BlockOp[]) => ops.map((o) => o.op);
const FENCE = "```";

describe("diffMarkdown", () => {
  it("keeps the blocks after a change inside a fenced code block unchanged", () => {
    const before = `# Title\n\n${FENCE}js\nconst a = 1;\nconst b = 2;\nconst c = 3;\n${FENCE}\n\nClosing paragraph.\n`;
    const after = before.replace("const b = 2;", "const b = 20;");
    const ops = diffMarkdown(before, after);
    expect(kinds(ops)).toEqual(["equal", "modified", "equal"]);
    const last = ops[2];
    if (last?.op !== "equal") throw new Error("expected equal");
    expect(last.new.token.type).toBe("paragraph");
  });

  it("aligns list items one by one", () => {
    const ops = diffMarkdown("- alpha one\n- beta two three\n- gamma\n", "- alpha one\n- beta two four\n- gamma\n");
    expect(kinds(ops)).toEqual(["list"]);
    const list = ops[0];
    if (list?.op !== "list") throw new Error("expected list");
    expect(kinds(list.items)).toEqual(["equal", "modified", "equal"]);
  });

  it("shows an added list item as added", () => {
    const ops = diffMarkdown("- a\n- c\n", "- a\n- b\n- c\n");
    const list = ops[0];
    if (list?.op !== "list") throw new Error("expected list");
    expect(kinds(list.items)).toEqual(["equal", "added", "equal"]);
  });

  it("ignores renumbering of ordered list items", () => {
    const ops = diffMarkdown("1. first item\n2. second item\n", "1. new item\n2. first item\n3. second item\n");
    const list = ops[0];
    if (list?.op !== "list") throw new Error("expected list");
    expect(kinds(list.items)).toEqual(["added", "equal", "equal"]);
  });

  it("resolves a reference link that is defined in another block", () => {
    const before = "See [the docs][d].\n\nOld text.\n\n[d]: https://example.com/docs\n";
    const after = "See [the docs][d].\n\nNew text here.\n\n[d]: https://example.com/docs\n";
    const first = diffMarkdown(before, after)[0];
    if (first?.op !== "equal") throw new Error("expected equal");
    const frag = renderTokens([first.new.token], FILE);
    expect(frag.querySelector("a")?.getAttribute("href")).toBe("https://example.com/docs");
  });

  it("pairs a changed table and a changed heading", () => {
    const table = (v: string) => `| a | b |\n|---|---|\n| 1 | ${v} |\n`;
    expect(kinds(diffMarkdown(table("2"), table("3")))).toEqual(["modified"]);
    expect(kinds(diffMarkdown("# Release notes\n", "# Release notes v2\n"))).toEqual(["modified"]);
  });

  it("pairs a table that gets more rows than it had (D20)", () => {
    const head = "| Property | Default | Description |\n|---|---|---|\n";
    const row = (n: number) => `| prop.${n} | ${n} | Number of sessions each node keeps open to publish audit events, at least ${n}. |\n`;
    expect(kinds(diffMarkdown(head + row(1), head + row(1) + row(2) + row(3)))).toEqual(["modified"]);
    expect(kinds(diffMarkdown(head, head + row(1) + row(2)))).toEqual(["modified"]);
  });

  it("pairs a list that gets more items than it had (D20)", () => {
    const before = "- Build the image.\n";
    const after = `${before}- Scan the image for known vulnerabilities before release.\n- Push the image to the shared registry of the team.\n`;
    expect(kinds(diffMarkdown(before, after))).toEqual(["list"]);
  });

  it("does not pair two tables that share no row", () => {
    const a = "| a | b |\n|---|---|\n| one two three | four five six |\n";
    const b = "| x | y |\n|---|---|\n| seven eight | nine ten |\n| eleven | twelve |\n";
    expect(kinds(diffMarkdown(a, b))).toEqual(["removed", "added"]);
  });

  it("adds a note when the heading level changes", () => {
    const op = diffMarkdown("## Setup steps\n", "### Setup steps\n")[0];
    if (op?.op !== "modified") throw new Error("expected modified");
    expect(op.notes).toEqual(["Heading level 2 → 3"]);
  });

  it("adds notes for list type and code language changes", () => {
    const list = diffMarkdown("- a\n- b\n", "1. a\n2. b\n")[0];
    if (list?.op !== "list") throw new Error("expected list");
    expect(list.notes).toEqual(["List changed from bulleted to numbered"]);
    const code = diffMarkdown(`${FENCE}js\nx\n${FENCE}\n`, `${FENCE}ts\nx\n${FENCE}\n`)[0];
    if (code?.op !== "modified") throw new Error("expected modified");
    expect(code.notes).toEqual(["Code language changed from `js` to `ts`"]);
  });

  it("handles inserts at the start and deletes at the end", () => {
    expect(kinds(diffMarkdown("B para.\n\nC para.\n", "Brand new opening.\n\nB para.\n\nC para.\n"))).toEqual([
      "added",
      "equal",
      "equal",
    ]);
    expect(kinds(diffMarkdown("A para.\n\nB para.\n\nGone at the end.\n", "A para.\n\nB para.\n"))).toEqual([
      "equal",
      "equal",
      "removed",
    ]);
  });

  it("treats CRLF and a BOM as equal to plain LF text", () => {
    expect(kinds(diffMarkdown("# T\r\n\r\nText.\r\n", "\uFEFF# T\n\nText.\n"))).toEqual(["equal", "equal"]);
  });

  it("handles empty old or new text", () => {
    expect(kinds(diffMarkdown("", "# T\n\nText.\n"))).toEqual(["added", "added"]);
    expect(kinds(diffMarkdown("# T\n\nText.\n", ""))).toEqual(["removed", "removed"]);
  });
});

describe("pairing", () => {
  it("pairs the removed block with its edit, not with a new block before it", () => {
    const before = "The deployment uses three regions and two zones.\n";
    const after = "A completely unrelated new paragraph.\n\nThe deployment uses four regions and two zones.\n";
    expect(kinds(diffMarkdown(before, after))).toEqual(["added", "modified"]);
  });

  it("does not pair blocks below the similarity threshold", () => {
    const ops = diffMarkdown("alpha beta gamma delta\n", "epsilon zeta eta theta\n");
    expect(kinds(ops)).toEqual(["removed", "added"]);
  });

  it("pairs blocks at the threshold", () => {
    // 2 of 8 words kept on each side: 2 × 2 / 16 = 0.25.
    const a = "alpha beta gamma delta epsilon zeta eta theta";
    const b = "alpha beta iota kappa lambda mu nu xi";
    expect(similarity(a, b)).toBe(MIN_WORD_SIMILARITY);
    expect(kinds(diffMarkdown(`${a}\n`, `${b}\n`))).toEqual(["modified"]);
    expect(similarity(a, "alpha iota kappa lambda mu nu xi omicron")).toBeLessThan(MIN_WORD_SIMILARITY);
  });

  it("does not count one or two kept words between larger edits (D29)", () => {
    expect(similarity("one two three the four five six", "seven eight nine the ten eleven twelve")).toBe(0);
    // A kept run of three words counts: 2 × 3 / 18.
    expect(similarity("one two three the big house four five six", "seven eight nine the big house ten eleven twelve")).toBeCloseTo(1 / 3);
  });

  it("pairs a paragraph that keeps its first sentence and rewrites the rest", () => {
    const first = "A log entry spans every leg of its message, and legs can run on different instances.";
    const before = `${first} Only the instance that visited a route completes it, so the copy never sees the routes close.\n`;
    const after = `${first} Since stage two one consumer applies every event of a group to the entries of that group, so the entry it holds sees every route of every instance close, and no copy decides from part of its routes. A refused write rolls its event back.\n`;
    expect(kinds(diffMarkdown(before, after))).toEqual(["modified"]);
  });

  it("chooses the pairs with the highest total score, not the first pair that fits", () => {
    // The paragraphs could pair (score 0.4), but then the lists could not.
    const ops = diffMarkdown("Old block here.\n\n- a\n- b\n", "- a\n- b\n- c\n\nNew block.\n");
    expect(kinds(ops)).toEqual(["removed", "list", "added"]);
  });

  it("pairs a table whose rows keep their IDs but get new texts", () => {
    const head = "| ID | Requirement |\n| --- | --- |\n";
    const before = `${head}| R-1 | alpha beta gamma delta |\n| R-2 | epsilon zeta eta theta |\n| R-3 | iota kappa lambda mu |\n`;
    const after = `${head}| R-1 | Retired: nu xi omicron |\n| R-2 | Retired: pi rho sigma |\n| R-3 | Retired: tau upsilon phi |\n`;
    expect(kinds(diffMarkdown(before, after))).toEqual(["modified"]);
  });

  it("gives similarity 1 to blocks without words", () => {
    expect(similarity("---", "***")).toBe(1);
    expect(kinds(diffMarkdown("---\n", "***\n"))).toEqual(["modified"]);
  });

  it("keeps the list token for list operations", () => {
    const op = diffMarkdown("- a b\n", "- a c\n")[0];
    if (op?.op !== "list") throw new Error("expected list");
    expect((op.new.token as Tokens.List).items).toHaveLength(1);
  });
});

describe("YAML front matter", () => {
  const types = (text: string) => lex(text).filter((t) => t.type !== "space").map((t) => t.type);

  it("lexes front matter at the start of a file as one block", () => {
    const tokens = lex("---\nname: x\ndescription: >\n  long text\n---\n\n# Title\n");
    expect(tokens.map((t) => t.type).filter((t) => t !== "space")).toEqual([FRONT_MATTER, "heading"]);
    expect((tokens[0] as unknown as { text: string }).text).toBe("name: x\ndescription: >\n  long text");
  });

  it("accepts CRLF line ends, a BOM, the end line ..., and an empty block", () => {
    expect(types("\uFEFF---\r\nname: x\r\n...\r\ntext\r\n")).toEqual([FRONT_MATTER, "paragraph"]);
    expect(types("---\n---\ntext\n")).toEqual([FRONT_MATTER, "paragraph"]);
  });

  it("keeps rules that are not at the start, or that have no end line", () => {
    expect(types("text\n\n---\nname: x\n---\n")).toEqual(["paragraph", "hr", "heading"]);
    expect(types("---\n\ntext\n")).toEqual(["hr", "paragraph"]);
  });

  it("pairs a changed front matter block", () => {
    const ops = diffMarkdown("---\nname: a\ntitle: one\n---\n\nBody.\n", "---\nname: a\ntitle: two\n---\n\nBody.\n");
    expect(kinds(ops)).toEqual(["modified", "equal"]);
  });
});
