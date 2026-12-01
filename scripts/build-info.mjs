// Build number of the Safari app and the popup page with the change log
// and the additions to the window of the Safari app (docs/safari-build-changelog/spec.md, C1, C4, C11-C13, CD5).
import { Marked } from "marked";

const two = (n) => String(n).padStart(2, "0");

/** C1: the UTC time of `now` as YYMMDDHHmm; installed + 1 when the installed number is not lower. */
export function buildNumber(now, installed) {
  const stamp = [
    now.getUTCFullYear() % 100,
    now.getUTCMonth() + 1,
    now.getUTCDate(),
    now.getUTCHours(),
    now.getUTCMinutes(),
  ]
    .map(two)
    .join("");
  if (typeof installed !== "string" || !/^\d+$/.test(installed)) return stamp;
  const previous = Number(installed);
  return previous >= Number(stamp) ? String(previous + 1) : stamp;
}

const ESCAPES = { "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" };
const escape = (text) => text.replace(/[&<>"']/g, (c) => ESCAPES[c]);

// C5 allows no HTML, links, or images in the change log. If one is there anyway, the page shows
// raw HTML as text, the text of a link without the link, and the alternative text of an image (CI2).
const changelogMarked = new Marked({
  renderer: {
    html: ({ text }) => escape(text),
    link({ tokens }) {
      return this.parser.parseInline(tokens);
    },
    image: ({ text }) => escape(text),
  },
});

/** C4, C11: "Version 0.1.0 · Build 2612011032", escaped. `build` null shows "dev". */
export function versionLine(version, build) {
  return `Version ${escape(version)} · Build ${escape(build ?? "dev")}`;
}

/** C4, C12: the change log as HTML with no script; "# Change log" becomes h2, the dates h3. */
export function renderChangelog(changelog) {
  const tokens = changelogMarked.lexer(changelog);
  // The page title is the only h1, so each heading of the change log moves one level down.
  changelogMarked.walkTokens(tokens, (token) => {
    if (token.type === "heading") token.depth = Math.min(token.depth + 1, 6);
  });
  return changelogMarked.parser(tokens);
}

/** C4: the popup page as one HTML document with no script. `build` null shows "dev". */
export function renderPopup({ version, build, changelog }) {
  const body = renderChangelog(changelog);
  return `<!doctype html>
<html lang="en">
<head>
<meta charset="utf-8">
<meta name="color-scheme" content="light dark">
<title>Markdown Review for Bitbucket</title>
<link rel="stylesheet" href="popup.css">
</head>
<body>
<header>
<h1>Markdown Review for Bitbucket</h1>
<p class="build">${versionLine(version, build)}</p>
</header>
<main>
${body}</main>
</body>
</html>
`;
}

// The icon of the app window in the Main.html that safari-web-extension-packager generates (CD9).
const APP_ICON = /<img\s[^>]*\bsrc="\.\.\/Icon\.png"[^>]*>/;

/** C11, C12, C14: the template Main.html with the version line and the change log added. */
export function renderAppPage(template, { version, build, changelog }) {
  const icon = APP_ICON.exec(template);
  if (!icon) throw new Error('Main.html of the Safari app has no <img src="../Icon.png">');
  const end = template.lastIndexOf("</body>");
  const afterIcon = icon.index + icon[0].length;
  if (end < afterIcon) throw new Error("Main.html of the Safari app has no </body> after the icon");
  return [
    template.slice(0, afterIcon),
    `\n    <p class="build">${versionLine(version, build)}</p>`,
    template.slice(afterIcon, end),
    `    <section class="changelog">\n${renderChangelog(changelog)}    </section>\n`,
    template.slice(end),
  ].join("");
}

// The fixed window size of the template Main.storyboard: in the window, its view, and the web view (CD11).
const TEMPLATE_SIZE = 'width="425" height="325"';

/** C13: the template Main.storyboard with the window and its views at the given size. */
export function resizeAppWindow(storyboard, { width, height }) {
  const parts = storyboard.split(TEMPLATE_SIZE);
  if (parts.length !== 4) {
    throw new Error(`Main.storyboard of the Safari app has the size 425 × 325 in ${parts.length - 1} places, not in 3`);
  }
  return parts.join(`width="${width}" height="${height}"`);
}
