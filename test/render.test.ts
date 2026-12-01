import { describe, expect, it } from "vitest";
import { FRONT_MATTER_CLASS, GATE_CLASS, GATE_SRC_ATTR, isExternalImage, loadGatedImage, resolveRepoUrl, SOURCE_URL_ATTR } from "../src/markdown/render";
import { FILE, render } from "./helpers";

describe("sanitizing", () => {
  it("removes style, id, name, and event handler attributes", () => {
    const frag = render('<p style="position:fixed" id="x" name="y" onclick="alert(1)" data-x="1" class="ok">text</p>');
    const p = frag.querySelector("p");
    expect(p).not.toBeNull();
    for (const attr of ["style", "id", "name", "onclick", "data-x"]) expect(p?.hasAttribute(attr)).toBe(false);
  });

  it("removes scripts, frames, forms, and javascript: URLs", () => {
    const frag = render(
      '<script>alert(1)</script>\n\n<iframe src="https://x"></iframe>\n\n<form><input value="a"><button>b</button></form>\n\n[click](javascript:alert(1))',
    );
    for (const tag of ["script", "iframe", "form", "input", "button"]) expect(frag.querySelector(tag)).toBeNull();
    expect(frag.querySelector("a")?.getAttribute("href") ?? null).toBeNull();
  });

  it("shows task-list markers as text", () => {
    const frag = render("- [x] done\n- [ ] todo\n");
    expect(Array.from(frag.querySelectorAll(".brx-task"), (e) => e.textContent)).toEqual(["☑", "☐"]);
    expect(frag.querySelector("input")).toBeNull();
  });

  it("shows YAML front matter as escaped text in a code block", () => {
    const frag = render("---\ntitle: <b>x</b> & y\n---\n\nBody.\n");
    const pre = frag.querySelector(`pre.${FRONT_MATTER_CLASS}`);
    expect(pre?.querySelector("code.language-yaml")?.textContent).toBe("title: <b>x</b> & y");
    expect(pre?.querySelector("b")).toBeNull();
    expect(frag.querySelector("hr, h2")).toBeNull();
  });
});

describe("URL rewriting", () => {
  const img = (src: string) => render(`![i](${src})`).querySelector("img")?.getAttribute("src");
  const link = (href: string) => render(`[l](${href})`).querySelector("a")?.getAttribute("href");

  it("resolves relative images to raw file URLs", () => {
    expect(img("a.png")).toBe("/ws/repo/raw/abc123/docs/guide/a.png");
    expect(img("../b.png")).toBe("/ws/repo/raw/abc123/docs/b.png");
    expect(img("/c.png")).toBe("/ws/repo/raw/abc123/c.png");
  });

  it("resolves relative links to source URLs and keeps query and fragment", () => {
    expect(link("other.md?plain=1#sec")).toBe("/ws/repo/src/abc123/docs/guide/other.md?plain=1#sec");
    expect(link("#local")).toBe("#local");
    expect(link("https://example.com/x")).toBe("https://example.com/x");
  });

  it("keeps the Markdown URL on rewritten links and images only", () => {
    const f = render("[l](../x.md) [e](https://example.com/) ![i](a.png)");
    expect(f.querySelector("a")?.getAttribute(SOURCE_URL_ATTR)).toBe("../x.md");
    expect(f.querySelectorAll("a")[1]?.hasAttribute(SOURCE_URL_ATTR)).toBe(false);
    expect(f.querySelector("img")?.getAttribute(SOURCE_URL_ATTR)).toBe("a.png");
  });

  it("encodes folders with spaces, #, ?, and non-ASCII characters", () => {
    const file = { ...FILE, path: "docs/my dir/ü #1?/readme.md" };
    expect(resolveRepoUrl("a b.md", file, "src")).toBe("/ws/repo/src/abc123/docs/my%20dir/%C3%BC%20%231%3F/a%20b.md");
  });

  it("gates images from other hosts", () => {
    for (const src of ["https://other.example/x.png", "//cdn.example/x.png"]) {
      const frag = render(`![alt text](${src})`);
      expect(frag.querySelector("img")).toBeNull();
      const gate = frag.querySelector(`.${GATE_CLASS}`);
      expect(gate?.getAttribute(GATE_SRC_ATTR)).toBe(src);
    }
    expect(isExternalImage("https://bitbucket.org/ws/repo/raw/abc/x.png")).toBe(false);
    expect(isExternalImage("data:image/png;base64,AAAA")).toBe(false);
  });

  it("loads a gated image without a referrer after a click", () => {
    const frag = render("![alt text](https://other.example/x.png)");
    const gate = frag.querySelector(`.${GATE_CLASS}`);
    if (!gate) throw new Error("no gate");
    loadGatedImage(gate);
    const loaded = frag.querySelector("img");
    expect(loaded?.getAttribute("src")).toBe("https://other.example/x.png");
    expect(loaded?.referrerPolicy).toBe("no-referrer");
    expect(loaded?.alt).toBe("alt text");
  });
});
