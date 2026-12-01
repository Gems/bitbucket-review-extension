import { lex, toBlocks } from "../src/markdown/blocks";
import { renderTokens, type FileRef } from "../src/markdown/render";

export const FILE: FileRef = { fullName: "ws/repo", commit: "abc123", path: "docs/guide/readme.md" };

/** Renders a Markdown text to a sanitized fragment. */
export function render(markdown: string, file: FileRef | null = FILE): DocumentFragment {
  return renderTokens(lex(markdown), file);
}

/** Renders the first block of a Markdown text. */
export function renderFirstBlock(markdown: string, file: FileRef | null = FILE): DocumentFragment {
  const block = toBlocks(lex(markdown))[0];
  if (!block) throw new Error("no block");
  return renderTokens([block.token], file);
}

/** Text of a node after removing the elements that match the selector. */
export function textWithout(node: Node, selector: string | null): string {
  const copy = node.cloneNode(true) as Element | DocumentFragment;
  if (selector) for (const el of Array.from(copy.querySelectorAll(selector))) el.remove();
  return copy.textContent ?? "";
}

export const noSpace = (s: string) => s.replace(/\s+/gu, "");

export function texts(node: ParentNode, selector: string): string[] {
  return Array.from(node.querySelectorAll(selector), (el) => el.textContent ?? "");
}

/** Deterministic pseudo-random numbers (mulberry32). */
export function rng(seed: number): () => number {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}
