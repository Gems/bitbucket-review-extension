// Local preview of the built content script on a page with Bitbucket's card
// structure and fake /!api/2.0 answers. Not part of the extension.
//   npm run dev            then open http://localhost:5179/ws/repo/pull-requests/1/diff
//   ?theme=dark            dark theme
//   ?load=individually     the filter bar has Bitbucket's file buttons, as with Load files: Individually
import { createServer } from "node:http";
import { readFile } from "node:fs/promises";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

const root = join(dirname(fileURLToPath(import.meta.url)), "..");
const port = Number(process.env.PORT ?? 5179);
const api = "/!api/2.0/repositories/ws/repo";

const json = (body) => ({ type: "application/json", body: JSON.stringify(body) });
const file = (path, type) => async () => ({ type, body: await readFile(join(root, path)) });

const routes = {
  "/content.js": file("dist/chrome/content.js", "text/javascript"),
  "/styles.css": file("dist/chrome/styles.css", "text/css"),
  [`${api}/pullrequests/1`]: async () =>
    json({
      source: { commit: { hash: "src1" }, repository: { full_name: "ws/repo" } },
      destination: { commit: { hash: "dst1" }, repository: { full_name: "ws/repo" } },
    }),
  [`${api}/diffstat/src1..dst1?topic=true`]: async () =>
    json({
      values: [
        { status: "modified", old: { path: "docs/guide.md" }, new: { path: "docs/guide.md" } },
        // The fixture shows this card as a lazy-load placeholder until it loads.
        { status: "added", old: null, new: { path: "docs/later.md" } },
      ],
    }),
  [`${api}/merge-base/src1..dst1`]: async () => json({ hash: "base1" }),
  [`${api}/src/base1/docs/guide.md`]: file("dev/sample-old.md", "text/plain"),
  [`${api}/src/src1/docs/guide.md`]: file("dev/sample-new.md", "text/plain"),
  [`${api}/src/src1/docs/later.md`]: file("dev/sample-new.md", "text/plain"),
};

// Emulates the file menu "…" (spec R29, R30). The menu is a portal outside
// the card; the "…" button names it with aria-controls. "View side-by-side"
// toggles the diff of the card in place, as on Bitbucket. "View entire file"
// opens a modal with Bitbucket's structure; its "…" button toggles the
// side-by-side diff of the modal and of the card together, as on Bitbucket.
const MENU_SCRIPT = `
const toggleSplit = (grid, split) => {
  grid.classList.toggle("side-by-side", split);
  for (const row of grid.querySelectorAll('[role="row"]')) {
    const cells = row.querySelectorAll('[data-qa="code-line"]');
    if (split && cells.length === 1) row.append(cells[0].cloneNode(true));
    if (!split && cells.length === 2) cells[1].remove();
  }
};
const MODAL = '<section role="dialog" aria-modal="true" data-testid="modal-dialog" style="position:fixed;inset:40px 10%;display:flex;flex-direction:column;border:1px solid #888;border-radius:4px;z-index:510">'
  + '<div data-testid="modal-dialog--header" style="display:flex;justify-content:space-between;padding:12px 16px"><h1 data-testid="modal-dialog--title" style="margin:0;font-size:20px"><span><h2 data-qa="bk-filepath" style="margin:0;font-size:20px">docs/guide.md</h2></span></h1>'
  + '<button data-testid="view-entire-file-dropdown-menu--trigger">…</button></div>'
  + '<div data-testid="modal-dialog--scrollable" style="flex:1;overflow:auto"><div data-testid="modal-dialog--body" style="padding:0 2px"><div><div><div></div></div></div></div></div>'
  + '<div data-testid="modal-dialog--footer" style="display:flex;justify-content:flex-end;padding:12px 16px"><button>Close</button></div></section>';
let menus = 0;
document.addEventListener("click", (event) => {
  const modal = document.querySelector('[data-testid="modal-dialog"]');
  if (modal && event.target.closest('[data-testid="modal-dialog--footer"] button')) modal.remove();
  if (modal && event.target.closest('[data-testid="view-entire-file-dropdown-menu--trigger"]')) {
    const split = !modal.querySelector('[role="grid"]').classList.contains("side-by-side");
    toggleSplit(modal.querySelector('[role="grid"]'), split);
    toggleSplit(modal.card.querySelector('[data-qa="bk-file__content"] > [role="grid"]'), split);
  }
  const open = document.querySelector('[role="menu"]');
  const grid = open?.card.querySelector('[data-qa="bk-file__content"] > [role="grid"]');
  if (open && event.target.closest('[data-qa="pr-diff-file-side-by-side"]')) toggleSplit(grid, !grid.classList.contains("side-by-side"));
  if (open && event.target.closest('[data-qa="pr-diff-file-view-entire-file"]')) {
    const portal = document.createElement("div");
    portal.innerHTML = MODAL;
    portal.firstChild.card = open.card;
    portal.firstChild.style.background = getComputedStyle(document.body).backgroundColor;
    document.body.append(portal);
    // Bitbucket loads the entire file after the modal has opened.
    setTimeout(() => portal.querySelector('[data-testid="modal-dialog--body"] > div > div > div').append(grid.cloneNode(true)), 300);
  }
  open?.remove();
  const button = event.target.closest('[data-qa="bk-file__menu"] button');
  if (!button || open?.card === button.closest("article")) return;
  const menu = document.createElement("div");
  menu.setAttribute("role", "menu");
  menu.id = "menu-" + ++menus;
  button.setAttribute("aria-controls", menu.id);
  menu.card = button.closest("article");
  const split = menu.card.querySelector('[role="grid"]').classList.contains("side-by-side");
  menu.innerHTML = '<div role="menuitem" data-qa="pr-diff-file-view-entire-file">View entire file</div>'
    + '<div role="menuitem" data-qa="pr-diff-file-side-by-side">' + (split ? "View unified" : "View side-by-side") + "</div>";
  const r = button.getBoundingClientRect();
  menu.style.cssText = "position:absolute;padding:4px 0;border:1px solid #888;border-radius:4px;background:inherit;cursor:pointer;top:" + (r.bottom + scrollY + 4) + "px;left:" + (r.right + scrollX - 160) + "px;width:160px";
  for (const item of menu.children) item.style.cssText = "padding:6px 12px";
  document.body.append(menu);
});
`;

// Bitbucket's counter and file buttons in the filter bar, as with Load files: Individually (spec R45).
const FILE_BUTTONS = `
const settings = document.querySelector(".filter-right > button:last-child");
const counter = document.createElement("span");
counter.innerHTML = "<h6 style='margin:0'>1 of 3</h6>";
const files = document.createElement("span");
files.style.display = "flex";
files.innerHTML = '<div role="presentation" style="margin-right:4px"><button type="button" class="file-button" disabled aria-label="Previous file">&lsaquo;</button></div><div role="presentation"><button type="button" class="file-button" aria-label="Next file">&rsaquo;</button></div>';
settings.before(counter, files);
`;

async function page(theme, individually) {
  const fixture = await readFile(join(root, "test/fixtures/bitbucket-pr.html"), "utf8");
  return {
    type: "text/html; charset=utf-8",
    body: `<!doctype html><html data-color-mode="${theme}"><head><meta charset="utf-8"><title>Preview</title>
<link rel="stylesheet" href="/styles.css">
<style>body{margin:24px;font-family:system-ui;background:${theme === "dark" ? "#1d2125" : "#fff"};color:${theme === "dark" ? "#dee4ea" : "#172b4d"}}
article{border:1px solid #888;border-radius:4px;margin-bottom:16px}
[data-qa="bk-file__header"]{display:flex;flex-wrap:wrap;align-items:center;gap:8px;padding:4px 8px;position:sticky;top:var(--pr-compact-header-bottom,0);z-index:180;background:${theme === "dark" ? "#22272b" : "#f8f8f8"}}
[data-qa="bk-file__header"]>div:last-child{margin-left:auto;display:flex;align-items:center}
[data-qa="bk-file__actions"]{display:flex;align-items:flex-start}
.filter-bar{display:flex;flex-wrap:wrap;justify-content:space-between;align-items:center;gap:8px;margin-bottom:12px}
.filter-menus,.filter-right{display:flex;align-items:center;gap:8px}
.filter-bar button:not(.brx-nav-button){height:32px;min-width:32px;border:1px solid ${theme === "dark" ? "#454f59" : "#dfe1e6"};border-radius:6px;background:transparent;color:inherit}
.filter-bar button:disabled{opacity:0.4}</style>
</head><body>${fixture}<script>${MENU_SCRIPT}</script>${individually ? `<script>${FILE_BUTTONS}</script>` : ""}<script src="/content.js"></script></body></html>`,
  };
}

createServer(async (req, res) => {
  const url = new URL(req.url ?? "/", `http://localhost:${port}`);
  try {
    const key = `${url.pathname}${url.search}`;
    const route = routes[key] ?? routes[url.pathname];
    const result = route
      ? await route()
      : url.pathname.startsWith("/ws/repo/pull-requests/")
        ? await page(url.searchParams.get("theme") === "dark" ? "dark" : "light", url.searchParams.get("load") === "individually")
        : null;
    if (!result) {
      res.writeHead(404).end("not found");
      return;
    }
    res.writeHead(200, { "Content-Type": result.type, "Cache-Control": "no-store" }).end(result.body);
  } catch (err) {
    res.writeHead(500).end(String(err));
  }
}).listen(port, () => console.log(`preview: http://localhost:${port}/ws/repo/pull-requests/1/diff`));
