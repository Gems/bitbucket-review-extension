// Rendering (spec R7, R8, R9): Markdown tokens to sanitized DOM fragments,
// with repository-relative URLs rewritten and external images gated.
import DOMPurify, { type Config } from "dompurify";
import { Marked, type Token, type Tokens } from "marked";
import { FRONT_MATTER, type FrontMatterToken } from "./blocks";

/** The file revision that a rendered block belongs to. */
export type FileRef = {
  /** Repository full name, for example "workspace/repo". */
  fullName: string;
  commit: string;
  /** File path in the repository, without a leading slash. */
  path: string;
};

export const GATE_CLASS = "brx-img-gate";
export const GATE_SRC_ATTR = "data-brx-src";
/**
 * The URL as written in the Markdown, kept on rewritten links and images.
 * Word marks compare this URL, because the rewritten URL contains the commit,
 * and the old and new files have different commits.
 */
export const SOURCE_URL_ATTR = "data-brx-url";
const BITBUCKET_HOST = "bitbucket.org";
const SCHEME = /^[a-z][a-z0-9+.-]*:/i;

/** Class of the code block that shows a YAML front matter block (spec R26). */
export const FRONT_MATTER_CLASS = "brx-front-matter";

function escapeHtml(text: string): string {
  return text.replace(/[&<>"]/g, (c) => `&#${c.charCodeAt(0)};`);
}

const marked = new Marked({
  gfm: true,
  breaks: false,
  extensions: [
    {
      name: FRONT_MATTER,
      renderer: (token) =>
        `<pre class="${FRONT_MATTER_CLASS}"><code class="language-yaml">${escapeHtml((token as FrontMatterToken).text)}</code></pre>\n`,
    },
  ],
  renderer: {
    // R8 removes <input>; show task-list state as text.
    checkbox({ checked }: Tokens.Checkbox): string {
      return `<span class="brx-task">${checked ? "☑" : "☐"}</span> `;
    },
  },
});

const PURIFY_CONFIG: Config & { RETURN_DOM_FRAGMENT: true } = {
  USE_PROFILES: { html: true },
  FORBID_TAGS: [
    "style",
    "form",
    "input",
    "button",
    "select",
    "option",
    "textarea",
    "iframe",
    "frame",
    "frameset",
    "object",
    "embed",
    "base",
    "meta",
    "link",
  ],
  FORBID_ATTR: ["style", "id", "name", "target", "formaction", "srcdoc"],
  ALLOW_DATA_ATTR: false,
  RETURN_DOM_FRAGMENT: true,
};

/** Encodes each path segment; keeps the slashes. */
export function encodePath(path: string): string {
  return path
    .split("/")
    .filter((s) => s.length > 0)
    .map(encodeURIComponent)
    .join("/");
}

function folderOf(path: string): string {
  const i = path.lastIndexOf("/");
  return i < 0 ? "" : path.slice(0, i);
}

/**
 * Resolves a relative link or image URL against the file's folder.
 * Returns null for URLs that stay unchanged (fragments, absolute URLs, no file).
 */
export function resolveRepoUrl(url: string, file: FileRef | null, kind: "src" | "raw"): string | null {
  if (!file || url.startsWith("#") || url.startsWith("//") || SCHEME.test(url)) return null;
  const folder = encodePath(folderOf(file.path));
  const base = new URL(`https://repo.invalid/${folder}${folder ? "/" : ""}`);
  const resolved = new URL(url, base);
  const repo = encodePath(file.fullName);
  return `/${repo}/${kind}/${encodeURIComponent(file.commit)}${resolved.pathname}${resolved.search}${resolved.hash}`;
}

/** True when loading this image URL would contact a host other than bitbucket.org. */
export function isExternalImage(src: string): boolean {
  if (src.startsWith("data:")) return false;
  if (!src.startsWith("//") && !SCHEME.test(src)) return false;
  try {
    return new URL(src, `https://${BITBUCKET_HOST}/`).hostname !== BITBUCKET_HOST;
  } catch {
    return true;
  }
}

function gateImage(img: HTMLImageElement): void {
  const doc = img.ownerDocument;
  const src = img.getAttribute("src") ?? "";
  const alt = img.getAttribute("alt") ?? "";
  const gate = doc.createElement("span");
  gate.className = GATE_CLASS;
  gate.setAttribute(GATE_SRC_ATTR, src);
  gate.title = src;
  const button = doc.createElement("button");
  button.type = "button";
  button.className = "brx-img-gate-button";
  button.textContent = `Load image from ${hostOf(src)}`;
  const label = doc.createElement("span");
  label.className = "brx-img-gate-alt";
  label.textContent = alt;
  gate.append(button, label);
  img.replaceWith(gate);
}

function hostOf(src: string): string {
  try {
    return new URL(src, `https://${BITBUCKET_HOST}/`).hostname;
  } catch {
    return "another host";
  }
}

/** Loads a gated image after the user clicks its button (spec R9). */
export function loadGatedImage(gate: Element): void {
  const src = gate.getAttribute(GATE_SRC_ATTR);
  if (!src) return;
  const img = gate.ownerDocument.createElement("img");
  img.referrerPolicy = "no-referrer";
  img.alt = gate.querySelector(".brx-img-gate-alt")?.textContent ?? "";
  img.src = src;
  gate.replaceWith(img);
}

function rewrite(root: ParentNode, file: FileRef | null): void {
  for (const a of Array.from(root.querySelectorAll<HTMLAnchorElement>("a[href]"))) {
    const href = a.getAttribute("href") ?? "";
    const resolved = resolveRepoUrl(href, file, "src");
    if (resolved) {
      a.setAttribute(SOURCE_URL_ATTR, href);
      a.setAttribute("href", resolved);
    }
  }
  for (const img of Array.from(root.querySelectorAll<HTMLImageElement>("img[src]"))) {
    const src = img.getAttribute("src") ?? "";
    const resolved = resolveRepoUrl(src, file, "raw");
    if (resolved) {
      img.setAttribute(SOURCE_URL_ATTR, src);
      img.setAttribute("src", resolved);
    } else if (isExternalImage(src)) gateImage(img);
  }
}

function sanitize(html: string, file: FileRef | null): DocumentFragment {
  const fragment = DOMPurify.sanitize(html, PURIFY_CONFIG);
  rewrite(fragment, file);
  return fragment;
}

/** Renders block tokens to a sanitized fragment. */
export function renderTokens(tokens: Token[], file: FileRef | null): DocumentFragment {
  return sanitize(marked.parser(tokens), file);
}

/** Renders one item of a list as a sanitized <li> element. */
export function renderListItem(list: Tokens.List, item: Tokens.ListItem, file: FileRef | null): HTMLLIElement {
  const single: Tokens.List = { ...list, raw: item.raw, items: [item] };
  const li = renderTokens([single as Token], file).querySelector("li");
  return li ?? document.createElement("li");
}
