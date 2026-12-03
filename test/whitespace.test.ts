// Bitbucket's setting "Whitespace changes" in the rich diff (spec R40, D51, D52).
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { createApp } from "../src/app";
import { createApi, HttpError } from "../src/bitbucket/api";
import { savedIgnoreWhitespace } from "../src/bitbucket/dom";
import { diffMarkdown, type BlockOp } from "../src/markdown/blocks";
import { markCodeLines, markCodeSides, markTable } from "../src/markdown/words";
import { IGNORE_WHITESPACE_PREFERENCE, parseIgnoreWhitespace, WhitespaceSetting } from "../src/review/whitespace";
import { ENTIRE_BUTTON_CLASS, GAP_CLASS, isEntireFile } from "../src/ui/gaps";
import { countChanges } from "../src/ui/navigate";
import { buildSideBySide } from "../src/ui/side-by-side";
import { buildView } from "../src/ui/views";
import { DIFFSTAT_URL, fakeFetcher, json, MERGE_BASE_URL, PR_URL, prBody, text } from "./fakes";
import { render, texts } from "./helpers";
import PAGE from "./fixtures/bitbucket-pr.html?raw";

const IGNORE = { ignoreWhitespace: true };
const FENCE = "```";
const kinds = (ops: BlockOp[]) => ops.map((o) => o.op);

describe("diffMarkdown without whitespace changes (R40, D52)", () => {
  const cases: Array<[string, string, string]> = [
    ["a reflowed paragraph", "The service runs in two regions.\n", "The service runs\nin two regions.\n"],
    ["new trailing spaces", "Line one\nline two.\n", "Line one  \nline two.\n"],
    ["a table with new column padding", "| a | b |\n|---|---|\n| 1 | 2 |\n", "| a   | b   |\n| --- | --- |\n| 1   | 2   |\n"],
    ["a word split", "Use the setup script.\n", "Use the set up script.\n"],
    ["a reindented code line", `${FENCE}js\nif (a) {\n  run();\n}\n${FENCE}\n`, `${FENCE}js\nif (a) {\n    run();\n}\n${FENCE}\n`],
  ];

  for (const [name, before, after] of cases) {
    it(`gives an equal block for ${name}, and a change without the option`, () => {
      expect(kinds(diffMarkdown(before, after, IGNORE))).toEqual(["equal"]);
      expect(kinds(diffMarkdown(before, after))).not.toEqual(["equal"]);
    });
  }

  it("gives equal list items for new indentation of an item", () => {
    const before = "- one\n- two\n  more text\n- three changed\n";
    const after = "- one\n- two\n    more text\n- three changed again\n";
    const list = diffMarkdown(before, after, IGNORE)[0];
    if (list?.op !== "list") throw new Error("expected a list");
    expect(kinds(list.items)).toEqual(["equal", "equal", "modified"]);
  });

  it("gives an equal list when only the indentation changes its nesting", () => {
    expect(kinds(diffMarkdown("- a\n- b\n", "- a\n  - b\n", IGNORE))).toEqual(["equal"]);
  });

  it("still pairs a block with a real change next to a whitespace change", () => {
    const ops = diffMarkdown("The service runs in two regions.\n", "The service runs\nin three regions.\n", IGNORE);
    expect(kinds(ops)).toEqual(["modified"]);
  });

  it("collapses a block with only whitespace changes into a gap (R28)", () => {
    const before = "# Title\n\nFirst paragraph.\n\nSecond paragraph.\n\nThird paragraph.\n";
    const after = "# Title\n\nFirst\nparagraph.\n\nSecond paragraph.  \n\nThird paragraph.\n";
    const view = buildView({ ops: diffMarkdown(before, after, IGNORE), oldFile: null, newFile: null, banners: [], options: IGNORE });
    expect(countChanges(view)).toEqual({ modified: 0, added: 0, removed: 0 });
    expect(view.querySelectorAll(`.${GAP_CLASS}`)).toHaveLength(1);
  });
});

describe("code lines without whitespace changes (R40, D52)", () => {
  const before = "if (a) {\n  run();\n  stop();\n}";
  const after = "if (a) {\n    run();\n    halt();\n}";

  it("marks only the changed line and shows the new text of a reindented line", () => {
    const r = markCodeLines(before, after, "js", document, IGNORE);
    expect(texts(r.unified, ".brx-del-line")).toEqual(["  stop();"]);
    expect(texts(r.unified, ".brx-ins-line")).toEqual(["    halt();"]);
    expect(texts(r.unified, ".brx-line")).toEqual(["if (a) {", "    run();", "  stop();", "    halt();", "}"]);
  });

  it("marks the reindented line without the option", () => {
    expect(texts(markCodeLines(before, after, "js").unified, ".brx-del-line")).toEqual(["  run();", "  stop();"]);
  });

  it("keeps the own indentation of each side side by side (R31)", () => {
    const r = markCodeSides(before, after, "js", document, IGNORE);
    expect(texts(r.old, ".brx-line")).toEqual(["if (a) {", "  run();", "  stop();", "}"]);
    expect(texts(r.new, ".brx-line")).toEqual(["if (a) {", "    run();", "    halt();", "}"]);
  });

  it("applies to front matter blocks in both layouts", () => {
    const old = "---\ntitle: A\ntags:\n  - x\n---\n\nText.\n";
    const neu = "---\ntitle: B\ntags:\n    - x\n---\n\nText.\n";
    const input = { ops: diffMarkdown(old, neu, IGNORE), oldFile: null, newFile: null, banners: [], options: IGNORE };
    expect(texts(buildView(input), ".brx-front-matter .brx-del-line")).toEqual(["title: A"]);
    expect(texts(buildSideBySide(input), ".brx-front-matter .brx-del-line")).toEqual(["title: A"]);
  });
});

describe("table rows without whitespace changes (R40, D52)", () => {
  it("keeps a row with a word split as the same row", () => {
    const old = render("| id | text |\n|---|---|\n| 1 | setup script |\n| 2 | old |\n");
    const neu = render("| id | text |\n|---|---|\n| 1 | set up script |\n| 2 | new |\n");
    const r = markTable(old, neu, IGNORE);
    expect(r?.unified.querySelectorAll(".brx-tr-added, .brx-tr-removed")).toHaveLength(0);
  });
});

describe("reading the setting (D51)", () => {
  const USER_URL = "/!api/2.0/user";
  const PREF_URL = `/!api/internal/user/preferences/%7Bu1%7D/${IGNORE_WHITESPACE_PREFERENCE}/`;

  it("builds the URLs of the user and of the preference", async () => {
    const { api, calls } = fakeFetcher({ [USER_URL]: json({ uuid: "{u1}" }), [PREF_URL]: json("true") });
    expect(await api.currentUserUuid()).toBe("{u1}");
    expect(await api.userPreference("{u1}", IGNORE_WHITESPACE_PREFERENCE)).toBe("true");
    expect(calls.map((c) => c.url)).toEqual([USER_URL, PREF_URL]);
    expect(calls.every((c) => c.init.redirect === "error")).toBe(true);
  });

  it("maps 401 and 404 to HTTP errors", async () => {
    const { api } = fakeFetcher({ [USER_URL]: json({}, 401) });
    await expect(api.currentUserUuid()).rejects.toMatchObject({ status: 401 });
    await expect(api.userPreference("{u1}", IGNORE_WHITESPACE_PREFERENCE)).rejects.toBeInstanceOf(HttpError);
  });

  it("parses true and false as booleans or strings", () => {
    expect([true, "true", false, "false", "yes", null, { value: true }].map(parseIgnoreWhitespace)).toEqual([
      true,
      true,
      false,
      false,
      null,
      null,
      null,
    ]);
  });

  function setting(routes: Parameters<typeof fakeFetcher>[0]) {
    const { api, calls } = fakeFetcher(routes);
    const warn = vi.fn();
    return { setting: new WhitespaceSetting(api, warn), calls, warn };
  }

  it("reads the preference once per page", async () => {
    const { setting: s, calls } = setting({ [USER_URL]: json({ uuid: "{u1}" }), [PREF_URL]: json(true) });
    expect(await s.ignore()).toBe(true);
    expect(await s.ignore()).toBe(true);
    expect(calls).toHaveLength(2);
  });

  it("shows whitespace changes without a warning when signed out or without a saved preference", async () => {
    for (const routes of [{ [USER_URL]: json({}, 401) }, { [USER_URL]: json({ uuid: "{u1}" }) }]) {
      const { setting: s, warn } = setting(routes);
      expect(await s.ignore()).toBe(false);
      expect(warn).not.toHaveBeenCalled();
    }
  });

  it("shows whitespace changes and warns on an error or an unknown value", async () => {
    for (const routes of [
      { [USER_URL]: json({ uuid: "{u1}" }), [PREF_URL]: json({}, 500) },
      { [USER_URL]: json({ uuid: "{u1}" }), [PREF_URL]: json({ value: "on" }) },
    ]) {
      const { setting: s, warn } = setting(routes);
      expect(await s.ignore()).toBe(false);
      expect(warn).toHaveBeenCalledTimes(1);
    }
  });

  it("takes a saved value and tells whether it changed", async () => {
    const { setting: s, calls } = setting({ [USER_URL]: json({ uuid: "{u1}" }), [PREF_URL]: json(false) });
    expect(await s.ignore()).toBe(false);
    expect(await s.save(false)).toBe(false);
    expect(await s.save(true)).toBe(true);
    expect(await s.ignore()).toBe(true);
    expect(calls).toHaveLength(2);
  });

  it("finds the value in the submitted settings form only", () => {
    const form = document.createElement("form");
    const box = document.createElement("input");
    box.type = "checkbox";
    box.id = "diff-settings-ignore-whitespace-toggle";
    form.append(box);
    expect(savedIgnoreWhitespace(form)).toBe(true);
    box.checked = true;
    expect(savedIgnoreWhitespace(form)).toBe(false);
    expect(savedIgnoreWhitespace(document.createElement("form"))).toBeNull();
  });

  it("uses only same-origin URLs (invariant I3)", async () => {
    const urls: string[] = [];
    const api = createApi(async (url) => {
      urls.push(url);
      return new Response("{}", { status: 404 });
    });
    await new WhitespaceSetting(api, () => undefined).ignore();
    expect(urls.every((u) => u.startsWith("/!api/"))).toBe(true);
  });
});

describe("app with the setting (R40, D51)", () => {
  const USER_URL = "/!api/2.0/user";
  const PREF_URL = `/!api/internal/user/preferences/%7Bu1%7D/${IGNORE_WHITESPACE_PREFERENCE}/`;
  const PR_PAGE = { pathname: "/ws/repo/pull-requests/7/diff" };
  let app: ReturnType<typeof createApp> | null = null;

  beforeEach(() => {
    document.body.replaceChildren();
    document.body.insertAdjacentHTML("beforeend", PAGE);
  });

  afterEach(() => {
    app?.stop();
    app = null;
    document.querySelector("form#settings")?.remove();
  });

  function routes(preference: unknown) {
    return {
      [PR_URL]: json(prBody()),
      [DIFFSTAT_URL]: json({ values: [{ status: "modified", old: { path: "docs/guide.md" }, new: { path: "docs/guide.md" } }] }),
      [MERGE_BASE_URL]: json({ hash: "base1" }),
      [USER_URL]: json({ uuid: "{u1}" }),
      [PREF_URL]: json(preference),
      // Only the line breaks change: a reflowed paragraph.
      "/!api/2.0/repositories/ws/repo/src/base1/docs/guide.md": text("# Guide\n\nThe service runs in two regions.\n"),
      "/!api/2.0/repositories/ws/repo/src/src1/docs/guide.md": text("# Guide\n\nThe service runs\nin two regions.\n"),
    };
  }

  /** Bitbucket's settings dialog: a form with the checkbox "Whitespace changes" (checked: changes show). */
  function settingsForm(showChanges: boolean): HTMLFormElement {
    const form = document.createElement("form");
    form.id = "settings";
    const box = document.createElement("input");
    box.type = "checkbox";
    box.id = "diff-settings-ignore-whitespace-toggle";
    box.name = "shouldIgnoreWhitespace";
    box.checked = showChanges;
    form.append(box);
    document.body.append(form);
    return form;
  }

  const submit = (form: HTMLFormElement) => form.dispatchEvent(new Event("submit", { bubbles: true, cancelable: true }));
  const view = () => document.querySelector(".brx-view > .brx-content, .brx-view > div");
  const rendered = () => document.querySelector(".brx-view .brx-doc") !== null;
  const modified = () => document.querySelectorAll(".brx-view .brx-block-modified").length;

  it("sends no request for the setting in Diff mode", async () => {
    const { api, calls } = fakeFetcher(routes(true));
    app = createApp({ doc: document, location: PR_PAGE, api });
    await app.tick();
    expect(calls.map((c) => c.url)).not.toContain(USER_URL);
  });

  it("hides a whitespace change when Bitbucket hides whitespace changes", async () => {
    const { api, calls } = fakeFetcher(routes("true"));
    app = createApp({ doc: document, location: PR_PAGE, api, initialMode: "rich" });
    await app.tick();
    await vi.waitFor(() => expect(rendered()).toBe(true));
    expect(modified()).toBe(0);
    expect(calls.map((c) => c.url)).toContain(PREF_URL);
  });

  it("shows a whitespace change when Bitbucket shows whitespace changes", async () => {
    const { api } = fakeFetcher(routes(false));
    app = createApp({ doc: document, location: PR_PAGE, api, initialMode: "rich" });
    await app.tick();
    await vi.waitFor(() => expect(rendered()).toBe(true));
    expect(modified()).toBe(1);
  });

  it("builds the rich views again after Save with a new value, and keeps the entire-file state", async () => {
    const { api } = fakeFetcher(routes(false));
    app = createApp({ doc: document, location: PR_PAGE, api, initialMode: "rich" });
    // start() adds the submit listener.
    app.start();
    await vi.waitFor(() => expect(modified()).toBe(1));
    document.querySelector<HTMLButtonElement>(`.brx-tools .${ENTIRE_BUTTON_CLASS}`)?.click();
    submit(settingsForm(false));
    await vi.waitFor(() => expect(rendered() && modified() === 0).toBe(true));
    const root = view();
    expect(root && isEntireFile(root)).toBe(true);
  });

  it("builds nothing after Save with the same value, and nothing after stop()", async () => {
    const { api, calls } = fakeFetcher(routes(false));
    app = createApp({ doc: document, location: PR_PAGE, api, initialMode: "rich" });
    app.start();
    await vi.waitFor(() => expect(modified()).toBe(1));
    const count = calls.length;
    submit(settingsForm(true));
    await new Promise((r) => setTimeout(r, 0));
    expect(calls.length).toBe(count);
    app.stop();
    submit(settingsForm(false));
    await new Promise((r) => setTimeout(r, 0));
    expect(calls.length).toBe(count);
  });
});
