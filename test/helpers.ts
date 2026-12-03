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

/** The height of an entry of the file tree in addFileTree. */
export const TREE_ROW = 24;

export type FileTree = { section: HTMLElement; scroller: HTMLElement; entry: (href: string) => HTMLElement };

/**
 * Adds Bitbucket's file tree (spec R44; structure checked on 2026-12-03) with
 * one entry per href path, for example "docs/guide.md". jsdom has no layout:
 * only the scroll container and the entries get boxes. The container shows
 * `height` px from y = `top`; its buttons take 48 px above the first entry,
 * and each entry is TREE_ROW px high.
 */
export function addFileTree(paths: string[], view = { top: 100, height: 200 }): FileTree {
  const section = document.createElement("section");
  section.setAttribute("aria-expanded", "true");
  const region = document.createElement("div");
  region.setAttribute("role", "region");
  const tree = document.createElement("div");
  tree.id = "file-tree";
  const scroller = document.createElement("div");
  scroller.style.overflowY = "auto";
  const buttons = document.createElement("div");
  const list = document.createElement("ul");
  list.setAttribute("role", "list");
  for (const path of paths) {
    const li = document.createElement("li");
    const a = document.createElement("a");
    a.setAttribute("href", `#chg-${path}`);
    a.textContent = path;
    li.append(a);
    list.append(li);
  }
  scroller.append(buttons, list);
  tree.append(scroller);
  region.append(tree);
  section.append(region);
  document.body.append(section);

  let scrollTop = 0;
  Object.defineProperty(scroller, "scrollTop", {
    configurable: true,
    get: () => scrollTop,
    set: (value: number) => {
      scrollTop = value;
    },
  });
  Object.defineProperty(scroller, "clientHeight", { configurable: true, value: view.height });
  scroller.getBoundingClientRect = () => new DOMRect(0, view.top, 300, view.height);
  Array.from(list.querySelectorAll("a")).forEach((a, i) => {
    a.getBoundingClientRect = () => new DOMRect(0, view.top + 48 + i * TREE_ROW - scrollTop, 300, TREE_ROW);
    a.getClientRects = () => [a.getBoundingClientRect()] as unknown as DOMRectList;
  });
  const entry = (href: string) => list.querySelector<HTMLElement>(`a[href="#chg-${href}"]`) as HTMLElement;
  return { section, scroller, entry };
}
