import { existsSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import {
  buildNumber,
  renderAppPage,
  renderChangelog,
  renderPopup,
  resizeAppWindow,
  versionLine,
} from "../scripts/build-info.mjs";

const root = process.cwd();
const realChangelog = (): string => readFileSync(join(root, "CHANGELOG.md"), "utf8");
// Main.html and Main.storyboard as safari-web-extension-packager of Xcode 27.2 makes them.
const fixture = (name: string): string => readFileSync(join(root, "test", "fixtures", "safari-app", name), "utf8");
const manifest = (browser: string): Record<string, unknown> =>
  JSON.parse(readFileSync(join(root, "manifests", `${browser}.json`), "utf8")) as Record<string, unknown>;

describe("buildNumber (C1)", () => {
  it("is the UTC time as YYMMDDHHmm", () => {
    expect(buildNumber(new Date("2026-12-01T10:32:59Z"), null)).toBe("2612011032");
    expect(buildNumber(new Date("2027-01-02T03:04:00Z"), null)).toBe("2701020304");
  });

  it("uses the UTC date, not the local date", () => {
    expect(buildNumber(new Date("2026-12-01T23:30:00-02:00"), null)).toBe("2612020130");
  });

  it("is the time when the installed number is lower", () => {
    expect(buildNumber(new Date("2026-12-01T10:32:00Z"), "1")).toBe("2612011032");
    expect(buildNumber(new Date("2026-12-01T10:32:00Z"), "2612011031")).toBe("2612011032");
  });

  it("is the installed number + 1 when the installed number is not lower (CI1)", () => {
    expect(buildNumber(new Date("2026-12-01T10:32:00Z"), "2612011032")).toBe("2612011033");
    expect(buildNumber(new Date("2026-12-01T10:32:00Z"), "2612011040")).toBe("2612011041");
  });

  it("ignores an installed value that is not a number", () => {
    for (const installed of [null, "", "1.0", "abc"]) {
      expect(buildNumber(new Date("2026-12-01T10:32:00Z"), installed)).toBe("2612011032");
    }
  });
});

describe("renderPopup (C4)", () => {
  const changelog = "# Change log\n\n## 2026-12-01\n\n- First **change**.\n- Second change.\n\n## 2026-11-30\n\n- Old change.\n";

  it("shows the version and the build number", () => {
    const html = renderPopup({ version: "0.1.0", build: "2612011032", changelog });
    expect(html).toContain("Version 0.1.0 · Build 2612011032");
  });

  it('shows "dev" without a build number', () => {
    expect(renderPopup({ version: "0.1.0", build: null, changelog })).toContain("Version 0.1.0 · Build dev");
  });

  it("renders the dates as headings below the page title and the items as lists", () => {
    const doc = new DOMParser().parseFromString(renderPopup({ version: "0.1.0", build: null, changelog }), "text/html");
    expect([...doc.querySelectorAll("h1")].map((h) => h.textContent)).toEqual(["Markdown Review for Bitbucket"]);
    expect(doc.querySelector("main h2")?.textContent).toBe("Change log");
    expect([...doc.querySelectorAll("main h3")].map((h) => h.textContent)).toEqual(["2026-12-01", "2026-11-30"]);
    expect([...doc.querySelectorAll("main li")].map((li) => li.textContent)).toEqual([
      "First change.",
      "Second change.",
      "Old change.",
    ]);
    expect(doc.querySelector('link[rel="stylesheet"]')?.getAttribute("href")).toBe("popup.css");
  });

  it("shows HTML as text and drops links and images (C5, CI2)", () => {
    const html = renderPopup({
      version: "0.1.0",
      build: null,
      changelog: '- A [link](https://example.org) and ![alt](x.png) and <b onclick="x()">b</b>.\n\n<script>x()</script>\n',
    });
    const doc = new DOMParser().parseFromString(html, "text/html");
    expect(doc.querySelectorAll("script, a, img, b, [onclick]")).toHaveLength(0);
    expect(doc.querySelector("li")?.textContent).toBe('A link and alt and <b onclick="x()">b</b>.');
    expect(doc.querySelector("main")?.textContent).toContain("<script>x()</script>");
  });

  it("has no script for the real change log (CI2)", () => {
    const html = renderPopup({ version: "0.1.0", build: null, changelog: readFileSync(join(root, "CHANGELOG.md"), "utf8") });
    expect(html).not.toMatch(/<script|\son\w+=|javascript:/i);
    expect(html).toContain("<h3>");
  });
});

describe("versionLine and renderChangelog (C4, CD10)", () => {
  it("escapes the version and the build number", () => {
    expect(versionLine("0.1.0", "2612011032")).toBe("Version 0.1.0 · Build 2612011032");
    expect(versionLine("<b>", null)).toBe("Version &lt;b&gt; · Build dev");
  });

  it("gives the popup its version line and change log", () => {
    const changelog = realChangelog();
    const html = renderPopup({ version: "0.1.0", build: "2612011032", changelog });
    expect(html).toContain(`<p class="build">${versionLine("0.1.0", "2612011032")}</p>`);
    expect(html).toContain(`<main>\n${renderChangelog(changelog)}</main>`);
  });
});

describe("renderAppPage (C11, C12, C14)", () => {
  const template = fixture("Main.html");
  const changelog = "# Change log\n\n## 2026-12-01\n\n- First change.\n\n## 2026-11-30\n\n- Old change.\n";
  const input = { version: "0.1.0", build: "2612011032", changelog };
  const parse = (html: string): Document => new DOMParser().parseFromString(html, "text/html");
  /** The template with the two added parts removed. */
  const withoutAdditions = (page: string): string =>
    page.replace(/\n {4}<p class="build">[^<]*<\/p>/, "").replace(/ {4}<section class="changelog">\n[\s\S]*?<\/section>\n/, "");
  /** Only the two added parts. */
  const additions = (page: string): string =>
    [/<p class="build">[^<]*<\/p>/, /<section class="changelog">[\s\S]*?<\/section>/].map((re) => re.exec(page)?.[0] ?? "").join("\n");

  it("puts the version line right after the icon (C11)", () => {
    const doc = parse(renderAppPage(template, input));
    const icon = doc.querySelector('img[src="../Icon.png"]');
    expect(icon?.nextElementSibling?.outerHTML).toBe('<p class="build">Version 0.1.0 · Build 2612011032</p>');
  });

  it("puts the change log after the button, at the end of the body (C12)", () => {
    const doc = parse(renderAppPage(template, input));
    const section = doc.body.lastElementChild;
    expect(section?.matches("section.changelog")).toBe(true);
    expect(section?.previousElementSibling?.matches("button.open-preferences")).toBe(true);
    expect(section?.querySelector("h2")?.textContent).toBe("Change log");
    expect([...(section?.querySelectorAll("h3") ?? [])].map((h) => h.textContent)).toEqual(["2026-12-01", "2026-11-30"]);
    expect([...(section?.querySelectorAll("li") ?? [])].map((li) => li.textContent)).toEqual(["First change.", "Old change."]);
  });

  it("changes nothing else in the template (C14, CI6)", () => {
    const page = renderAppPage(template, input);
    expect(withoutAdditions(page)).toBe(template);
    const doc = parse(page);
    for (const selector of ["p.state-unknown", "p.state-on", "p.state-off", "button.open-preferences"]) {
      expect(doc.querySelectorAll(selector)).toHaveLength(1);
    }
    expect(doc.querySelector('link[rel="stylesheet"]')?.getAttribute("href")).toBe("../Style.css");
    expect(doc.querySelector("script")?.getAttribute("src")).toBe("../Script.js");
  });

  it("adds no script and keeps the Content Security Policy (CI5)", () => {
    const page = renderAppPage(template, { ...input, changelog: realChangelog() });
    expect(additions(page)).toContain("<h3>");
    expect(additions(page)).not.toMatch(/<script|\son\w+=|javascript:/i);
    expect(parse(page).querySelector('meta[http-equiv="Content-Security-Policy"]')?.getAttribute("content")).toBe(
      "default-src 'self'",
    );
  });

  it("throws when the template has no icon or no </body>", () => {
    expect(() => renderAppPage(template.replace('src="../Icon.png"', 'src="Other.png"'), input)).toThrow(
      'Main.html of the Safari app has no <img src="../Icon.png">',
    );
    expect(() => renderAppPage(template.replace("</body>", ""), input)).toThrow("no </body>");
  });
});

describe("resizeAppWindow (C13)", () => {
  const storyboard = fixture("Main.storyboard");
  const size = { width: 480, height: 600 };

  it("gives the window, its view, and the web view the new size", () => {
    const resized = resizeAppWindow(storyboard, size);
    expect(resized.match(/width="480" height="600"/g)).toHaveLength(3);
    expect(resized).toContain('<rect key="contentRect" x="196" y="240" width="480" height="600"/>');
    expect(resized.replaceAll('width="480" height="600"', 'width="425" height="325"')).toBe(storyboard);
  });

  it("throws when the template size is not in exactly three places", () => {
    const templateSize = 'width="425" height="325"';
    expect(() => resizeAppWindow(storyboard.replace(templateSize, ""), size)).toThrow("in 2 places, not in 3");
    expect(() => resizeAppWindow(`${storyboard}${templateSize}`, size)).toThrow("in 4 places, not in 3");
  });
});

describe("manifests (C3, CI3)", () => {
  it("gives the toolbar button and the popup to Safari only", () => {
    expect(manifest("chrome")).not.toHaveProperty("action");
    expect(manifest("firefox")).not.toHaveProperty("action");
    expect(manifest("safari")).toMatchObject({
      action: { default_title: "Markdown Review for Bitbucket", default_popup: "popup.html" },
    });
  });

  it("names files that exist", () => {
    const action = manifest("safari").action as { default_icon: Record<string, string> };
    for (const icon of Object.values(action.default_icon)) expect(existsSync(join(root, icon))).toBe(true);
    expect(existsSync(join(root, "src", "popup", "popup.css"))).toBe(true);
    expect(existsSync(join(root, "src", "popup", "app-window.css"))).toBe(true);
  });
});
