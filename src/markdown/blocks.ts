// Block alignment (spec R6, R17, R20): lex two Markdown texts, align their
// top-level blocks, and pair changed blocks that keep enough of their words.
// The same alignment is used for table rows (spec R19).
import { diffArrays } from "diff";
import { Marked, type Token, type Tokens } from "marked";
import { groupChanges, joinShortRuns } from "./runs";
import { words } from "./segment";

/** Pair threshold for the word similarity (spec D15, D29). */
export const MIN_WORD_SIMILARITY = 0.25;

/** Pair threshold for the item overlap of two lists or two tables (spec D20). */
export const MIN_ITEM_OVERLAP = 0.5;

/** Above this number of candidate pairs in one replace region, items are not paired. */
const MAX_PAIR_CANDIDATES = 2500;

export type Block = {
  key: string;
  /** Text used for similarity: the raw source without the list marker. */
  text: string;
  token: Token;
  items?: Block[];
};

/** Options of the block alignment. */
export type DiffOptions = {
  /** Bitbucket hides whitespace changes (spec R40, D52): sources that differ only in whitespace are equal. */
  ignoreWhitespace?: boolean;
};

export type BlockOp =
  | { op: "equal"; old: Block; new: Block }
  | { op: "removed"; old: Block }
  | { op: "added"; new: Block }
  | { op: "modified"; old: Block; new: Block; notes: string[] }
  | { op: "list"; old: Block; new: Block; items: BlockOp[]; notes: string[] };

const lexer = new Marked({ gfm: true, breaks: false });
const LIST_MARKER = /^[ \t]*(?:[-*+]|\d{1,9}[.)])[ \t]+/;

/** Token type of a YAML front matter block (spec R26). */
export const FRONT_MATTER = "front_matter";

export type FrontMatterToken = {
  type: typeof FRONT_MATTER;
  raw: string;
  /** The YAML between the delimiter lines. */
  text: string;
};

/** A line `---`, the YAML, then a line `---` or `...`, at the start of the document. */
const FRONT_MATTER_SOURCE = /^---[ \t]*\n(?:([\s\S]*?)\n)?(?:---|\.\.\.)[ \t]*(?:\n|$)/;

export function normalizeText(text: string): string {
  return text.replace(/^\uFEFF/, "").replace(/\r\n?/g, "\n");
}

/**
 * Lexes a full document. Reference links resolve over the whole document.
 * A YAML front matter block becomes one token of the type `front_matter`;
 * without it, marked reads its first line as a rule and its YAML as a heading.
 */
export function lex(text: string): Token[] {
  const source = normalizeText(text);
  const match = FRONT_MATTER_SOURCE.exec(source);
  if (!match) return lexer.lexer(source);
  const front: FrontMatterToken = { type: FRONT_MATTER, raw: match[0], text: match[1] ?? "" };
  return [front as Token, ...lexer.lexer(source.slice(match[0].length))];
}

/** The text without any whitespace: two sources with the same result differ only in whitespace (spec D52, as `git diff -w`). */
export function withoutWhitespace(text: string): string {
  return text.replace(/\s+/gu, "");
}

/** The text that the key of a block, list item, or table row compares (spec "Block alignment", step 3; D52). */
function keyText(text: string, options: DiffOptions): string {
  return options.ignoreWhitespace ? withoutWhitespace(text) : text;
}

function makeBlock(type: string, text: string, token: Token, options: DiffOptions): Block {
  return { key: `${type}\u0000${keyText(text, options)}`, text, token };
}

function toBlock(token: Token, options: DiffOptions): Block {
  const block = makeBlock(token.type, token.raw.trimEnd(), token, options);
  if (token.type === "list") {
    block.items = (token as Tokens.List).items.map((item) =>
      makeBlock("list_item", item.raw.replace(LIST_MARKER, "").trimEnd(), item as Token, options),
    );
  }
  return block;
}

export function toBlocks(tokens: Token[], options: DiffOptions = {}): Block[] {
  return tokens.filter((t) => t.type !== "space").map((t) => toBlock(t, options));
}

/**
 * Similarity of two texts: 2 × kept words / all words (1 when both have no words).
 * A kept run of one or two words between two larger edits does not count (spec D29).
 */
export function similarity(a: string, b: string): number {
  const wa = words(a);
  const wb = words(b);
  if (wa.length === 0 && wb.length === 0) return 1;
  const groups = joinShortRuns(groupChanges(wa, wb, diffArrays(wa, wb)), (xs) => xs.length);
  const kept = groups.reduce((n, g) => (g.equal ? n + g.old.length : n), 0);
  return (2 * kept) / (wa.length + wb.length);
}

function describeLang(lang: string | undefined): string {
  return lang ? `\`${lang}\`` : "none";
}

/** Notes for changes that word marks cannot show (spec R20). */
export function notesFor(a: Token, b: Token): string[] {
  const notes: string[] = [];
  if (a.type === "heading" && b.type === "heading") {
    const da = (a as Tokens.Heading).depth;
    const db = (b as Tokens.Heading).depth;
    if (da !== db) notes.push(`Heading level ${da} → ${db}`);
  } else if (a.type === "list" && b.type === "list") {
    const oa = (a as Tokens.List).ordered;
    const ob = (b as Tokens.List).ordered;
    if (oa !== ob) notes.push(ob ? "List changed from bulleted to numbered" : "List changed from numbered to bulleted");
  } else if (a.type === "code" && b.type === "code") {
    const la = (a as Tokens.Code).lang ?? "";
    const lb = (b as Tokens.Code).lang ?? "";
    if (la !== lb) notes.push(`Code language changed from ${describeLang(la)} to ${describeLang(lb)}`);
  } else if (a.type === "table" && b.type === "table") {
    if (JSON.stringify((a as Tokens.Table).align) !== JSON.stringify((b as Tokens.Table).align)) {
      notes.push("Table column alignment changed");
    }
  }
  return notes;
}

function pairOp(oldBlock: Block, newBlock: Block, options: DiffOptions): BlockOp {
  const notes = notesFor(oldBlock.token, newBlock.token);
  if (oldBlock.items && newBlock.items) {
    return { op: "list", old: oldBlock, new: newBlock, items: alignBlocks(oldBlock.items, newBlock.items, options), notes };
  }
  return { op: "modified", old: oldBlock, new: newBlock, notes };
}

export type AlignOp<T> =
  | { op: "equal"; old: T; new: T }
  | { op: "removed"; old: T }
  | { op: "added"; new: T }
  | { op: "paired"; old: T; new: T };

export type AlignOptions<T> = {
  /** Items with the same key are equal. */
  key: (item: T) => string;
  /** Text used for similarity. */
  text: (item: T) => string;
  /** Only compatible items can pair. */
  canPair?: (a: T, b: T) => boolean;
  /** Pair score; the default is the word similarity of the texts. */
  score?: (a: T, b: T) => number;
};

/** Pairs the items of one replace region (spec "Block alignment", step 5). */
function pairRegion<T>(removed: T[], added: T[], options: AlignOptions<T>): AlignOp<T>[] {
  const pairs: Array<[number, number]> = [];
  const n = removed.length;
  const m = added.length;
  if (n * m <= MAX_PAIR_CANDIDATES) {
    // Score of each candidate pair; -1 when the items cannot pair.
    const scores = removed.map((r) =>
      added.map((a) => {
        if (options.canPair && !options.canPair(r, a)) return -1;
        const score = options.score ? options.score(r, a) : similarity(options.text(r), options.text(a));
        return score >= MIN_WORD_SIMILARITY ? score : -1;
      }),
    );
    const scoreAt = (i: number, j: number) => scores[i]?.[j] ?? -1;
    // best[i][j]: the highest sum of pair scores for removed[i..] and added[j..], without crossing pairs.
    const best = Array.from({ length: n + 1 }, () => new Array<number>(m + 1).fill(0));
    const at = (i: number, j: number) => best[i]?.[j] ?? 0;
    for (let i = n - 1; i >= 0; i--) {
      for (let j = m - 1; j >= 0; j--) {
        const s = scoreAt(i, j);
        (best[i] as number[])[j] = Math.max(at(i + 1, j), at(i, j + 1), s >= 0 ? s + at(i + 1, j + 1) : 0);
      }
    }
    for (let i = 0, j = 0; i < n && j < m; ) {
      const s = scoreAt(i, j);
      if (s >= 0 && at(i, j) === s + at(i + 1, j + 1)) {
        pairs.push([i, j]);
        i++;
        j++;
      } else if (at(i, j) === at(i + 1, j)) {
        i++;
      } else {
        j++;
      }
    }
  }

  const ops: AlignOp<T>[] = [];
  let pi = 0;
  let pj = 0;
  for (const [i, j] of pairs) {
    for (; pi < i; pi++) ops.push({ op: "removed", old: removed[pi] as T });
    for (; pj < j; pj++) ops.push({ op: "added", new: added[pj] as T });
    ops.push({ op: "paired", old: removed[i] as T, new: added[j] as T });
    pi = i + 1;
    pj = j + 1;
  }
  for (; pi < removed.length; pi++) ops.push({ op: "removed", old: removed[pi] as T });
  for (; pj < added.length; pj++) ops.push({ op: "added", new: added[pj] as T });
  return ops;
}

/** Aligns two item lists by key and pairs similar items in each replace region. */
export function align<T>(oldItems: T[], newItems: T[], options: AlignOptions<T>): AlignOp<T>[] {
  const ops: AlignOp<T>[] = [];
  let oi = 0;
  let ni = 0;
  let removed: T[] = [];
  let added: T[] = [];
  const flush = () => {
    if (removed.length || added.length) ops.push(...pairRegion(removed, added, options));
    removed = [];
    added = [];
  };

  const oldKeys = oldItems.map(options.key);
  const newKeys = newItems.map(options.key);
  for (const change of diffArrays(oldKeys, newKeys)) {
    const n = change.count;
    if (change.removed) {
      removed.push(...oldItems.slice(oi, oi + n));
      oi += n;
    } else if (change.added) {
      added.push(...newItems.slice(ni, ni + n));
      ni += n;
    } else {
      flush();
      for (let k = 0; k < n; k++) {
        ops.push({ op: "equal", old: oldItems[oi + k] as T, new: newItems[ni + k] as T });
      }
      oi += n;
      ni += n;
    }
  }
  flush();
  return ops;
}

/** A list item, or a table row with the text of its first cell. */
export type Item = { key: string; text: string; first?: string };

/**
 * Pair score of two items: the word similarity of their texts. Two table rows
 * with the same non-empty first cell, for example an ID, score at least the
 * threshold, so a rewritten row pairs with its old row (spec D28). A row with
 * a higher similarity still wins, so a row inserted in a numbered table does
 * not shift the pairs.
 */
export function itemScore(a: Item, b: Item): number {
  const score = similarity(a.text, b.text);
  return a.first && a.first === b.first ? Math.max(score, MIN_WORD_SIMILARITY) : score;
}

/** The key of a table row from its cell texts (spec R19); without whitespace while Bitbucket hides whitespace changes (D52). */
export function rowKey(cells: string[], options: DiffOptions = {}): string {
  return cells.map((c) => keyText(c, options)).join("\u0000");
}

/** Items of a container block: list items, or table rows with the header row first. */
function itemsOf(block: Block, options: DiffOptions): Item[] | null {
  if (block.items) return block.items;
  if (block.token.type !== "table") return null;
  const table = block.token as Tokens.Table;
  return [table.header, ...table.rows].map((cells) => {
    const texts = cells.map((c) => c.text.trim());
    return { key: rowKey(texts, options), text: texts.join(" "), first: texts[0] };
  });
}

/**
 * Share of the items of the smaller container that the other container keeps,
 * equal or paired (spec D20). A table that gets more rows than it had still
 * keeps all its old rows.
 */
export function itemOverlap(a: Item[], b: Item[]): number {
  const n = Math.min(a.length, b.length);
  if (n === 0) return 0;
  const ops = align(a, b, { key: (x) => x.key, text: (x) => x.text, score: itemScore });
  return ops.filter((op) => op.op === "equal" || op.op === "paired").length / n;
}

/**
 * Pair score of two blocks: the word similarity. For two lists or two tables
 * that keep at least MIN_ITEM_OVERLAP of their items, the item overlap if it is higher.
 */
function blockScore(a: Block, b: Block, options: DiffOptions): number {
  const words = similarity(a.text, b.text);
  const ia = itemsOf(a, options);
  const ib = itemsOf(b, options);
  if (!ia || !ib) return words;
  const overlap = itemOverlap(ia, ib);
  return overlap >= MIN_ITEM_OVERLAP ? Math.max(words, overlap) : words;
}

/** Aligns two block lists and pairs the changed blocks. The keys of the blocks already follow `options` (toBlocks). */
export function alignBlocks(oldBlocks: Block[], newBlocks: Block[], options: DiffOptions = {}): BlockOp[] {
  const ops = align(oldBlocks, newBlocks, {
    key: (b) => b.key,
    text: (b) => b.text,
    canPair: (a, b) => a.token.type === b.token.type,
    score: (a, b) => blockScore(a, b, options),
  });
  return ops.map((op) => (op.op === "paired" ? pairOp(op.old, op.new, options) : op));
}

/**
 * Aligns two Markdown documents block by block (spec R6). With
 * `ignoreWhitespace`, blocks, list items, and table rows that differ only in
 * whitespace are equal (spec R40, D52).
 */
export function diffMarkdown(oldText: string, newText: string, options: DiffOptions = {}): BlockOp[] {
  return alignBlocks(toBlocks(lex(oldText), options), toBlocks(lex(newText), options), options);
}
