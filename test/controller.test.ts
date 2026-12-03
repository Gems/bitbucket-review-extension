import { readFileSync } from "node:fs";
import { join } from "node:path";
import { beforeEach, describe, expect, it } from "vitest";
import { HttpError } from "../src/bitbucket/api";
import { diffMarkdown } from "../src/markdown/blocks";
import { CardController, HIDDEN_BODY_CLASS, HIDDEN_DIFF_CLASS, type Loader } from "../src/ui/controller";
import { buildRichView } from "../src/ui/side-by-side";
import { applyTextWidth } from "../src/ui/text-width";
import { createModeSwitch } from "../src/ui/switch";

function deferred<T>() {
  let resolve!: (v: T) => void;
  let reject!: (e: unknown) => void;
  const promise = new Promise<T>((res, rej) => {
    resolve = res;
    reject = rej;
  });
  return { promise, resolve, reject };
}

function node(text: string): HTMLElement {
  const p = document.createElement("p");
  p.textContent = text;
  return p;
}

function setup(load: Loader, withActions = false) {
  document.body.replaceChildren();
  const root = document.createElement("article");
  const header = document.createElement("div");
  header.textContent = "header";
  let actions: HTMLElement | null = null;
  if (withActions) {
    actions = document.createElement("div");
    actions.append(document.createElement("button"));
    header.append(actions);
  }
  const body = document.createElement("div");
  body.textContent = "bitbucket diff";
  root.append(header, body);
  document.body.append(root);
  let controller: CardController | null = null;
  const modeSwitch = createModeSwitch(document, (mode) => void controller?.setMode(mode));
  controller = new CardController({ root, header, body, actions }, modeSwitch, load);
  const view = () => root.querySelector(".brx-view");
  return { root, header, actions, body, controller, view };
}

describe("CardController", () => {
  beforeEach(() => document.body.replaceChildren());

  it("keeps the last mode request when results arrive out of order", async () => {
    const results = [deferred<Node>(), deferred<Node>()];
    const signals: AbortSignal[] = [];
    const { controller, view } = setup((signal) => {
      signals.push(signal);
      return (results[signals.length - 1] ?? deferred<Node>()).promise;
    });
    const first = controller.setMode("rich");
    void controller.setMode("diff");
    const third = controller.setMode("rich");
    expect(signals[0]?.aborted).toBe(true);
    results[1]?.resolve(node("second view"));
    await third;
    results[0]?.resolve(node("first view"));
    await first;
    expect(view()?.textContent).toBe("second view");
    expect(controller.mode).toBe("rich");
  });

  it("shows an error with Retry and does not cache the failure", async () => {
    let calls = 0;
    const { controller, view } = setup(async () => {
      calls++;
      if (calls === 1) throw new HttpError(500, "/!api/2.0/x");
      return node("ok");
    });
    await controller.setMode("rich");
    expect(view()?.textContent).toContain("Could not load pull request data (HTTP 500).");
    const retry = view()?.querySelector<HTMLButtonElement>(".brx-retry");
    expect(retry).not.toBeNull();
    retry?.click();
    await new Promise((r) => setTimeout(r, 0));
    expect(view()?.textContent).toBe("ok");
    expect(calls).toBe(2);
  });

  it("uses the cached view when the user returns to a mode", async () => {
    let calls = 0;
    const { controller } = setup(async () => {
      calls++;
      return node("view");
    });
    await controller.setMode("rich");
    await controller.setMode("diff");
    await controller.setMode("rich");
    expect(calls).toBe(1);
  });

  it("puts the switch first in the header actions, before the comment button (D22)", () => {
    const { actions } = setup(async () => node("view"), true);
    expect(actions?.firstElementChild?.className).toBe("brx-switch");
    expect(Array.from(actions?.querySelectorAll(".brx-switch-button") ?? [], (b) => b.getAttribute("aria-label"))).toEqual(["Rich diff", "Diff"]);
  });

  it("keeps a click on the switch from reaching the header (D22)", async () => {
    const { header, controller } = setup(async () => node("view"), true);
    const seen: string[] = [];
    for (const type of ["mousedown", "click"]) header.addEventListener(type, () => seen.push(type));
    const button = header.querySelector<HTMLButtonElement>('.brx-switch-button[data-mode="rich"]');
    button?.dispatchEvent(new MouseEvent("mousedown", { bubbles: true }));
    button?.click();
    expect(seen).toEqual([]);
    expect(controller.mode).toBe("rich");
  });

  it("changes nothing but the switch in Diff mode (invariant I1)", async () => {
    const { root, body, controller } = setup(async () => node("view"));
    const without = () => {
      const copy = root.cloneNode(true) as HTMLElement;
      copy.querySelector(".brx-switch")?.remove();
      return copy.outerHTML;
    };
    const original = '<article><div>header</div><div>bitbucket diff</div></article>';
    expect(without()).toBe(original);
    await controller.setMode("rich");
    expect(body.classList.contains(HIDDEN_BODY_CLASS)).toBe(true);
    await controller.setMode("diff");
    expect(without()).toBe(original);
    controller.detach();
    expect(root.outerHTML).toBe(original);
  });

  it("builds a new view of the entire file for the modal of View entire file (R29)", async () => {
    const d = deferred<Node>();
    const { controller, view } = setup(() => d.promise);
    const loading = controller.setMode("rich");
    expect(controller.entireFileView()).toBeNull();
    const [before, after] = ["A.\n\nB.\n\nC.\n\nD.\n", "A.\n\nB.\n\nC.\n\nD changed.\n"];
    d.resolve(buildRichView({ ops: diffMarkdown(before, after), oldFile: null, newFile: null, banners: [] }));
    await loading;
    const copy = controller.entireFileView();
    expect(copy?.querySelectorAll(".brx-gap, .brx-collapsed")).toHaveLength(0);
    expect(copy?.hasAttribute("data-brx-entire")).toBe(true);
    // The card keeps its own view with the changes and their context.
    expect(copy?.isConnected).toBe(false);
    expect(view()?.querySelectorAll(".brx-gap")).toHaveLength(1);
    expect(view()?.querySelector(".brx-content")?.hasAttribute("data-brx-entire")).toBe(false);
    expect(document.querySelector(".brx-entire-button")?.getAttribute("aria-pressed")).toBe("false");
  });

  describe("buttons in the file header (R43, D55)", () => {
    const [before, after] = ["A.\n\nB.\n\nC.\n\nD.\n", "A.\n\nB.\n\nC.\n\nD changed.\n"];
    const rich = () => buildRichView({ ops: diffMarkdown(before, after), oldFile: null, newFile: null, banners: [] });
    const labels = (root: ParentNode | null | undefined) => Array.from(root?.querySelectorAll("button") ?? [], (b) => b.getAttribute("aria-label"));
    const enabled = (root: ParentNode | null | undefined) => Array.from(root?.querySelectorAll<HTMLButtonElement>(".brx-tools button") ?? [], (b) => !b.disabled);

    it("R43, D55: shows the buttons before the switch at once, disabled until the rich view has rendered", async () => {
      const d = deferred<Node>();
      const { actions, controller } = setup(() => d.promise, true);
      // A width with both width buttons enabled.
      applyTextWidth(document, 100);
      try {
        const loading = controller.setMode("rich");
        expect(Array.from(actions?.children ?? [], (c) => c.className)).toEqual(["brx-tools", "brx-switch", ""]);
        expect(actions?.querySelector(".brx-tools")?.getAttribute("aria-disabled")).toBe("true");
        expect(enabled(actions)).toEqual([false, false, false]);
        // A width change from another card does not enable them.
        applyTextWidth(document, 85);
        expect(enabled(actions)).toEqual([false, false, false]);
        d.resolve(rich());
        await loading;
        expect(actions?.querySelector(".brx-tools")?.hasAttribute("aria-disabled")).toBe(false);
        expect(enabled(actions)).toEqual([true, true, true]);
      } finally {
        applyTextWidth(document, null);
      }
      // The buttons for the changes are in the filter bar (R45), not in the file header.
      expect(labels(actions?.querySelector(".brx-tools"))).toEqual(["Narrower text", "Wider text", "Entire file"]);
      expect(actions?.querySelector(".brx-nav-button")).toBeNull();
      await controller.setMode("diff");
      expect(actions?.querySelector(".brx-tools")).toBeNull();
      await controller.setMode("rich");
      expect(actions?.firstElementChild?.className).toBe("brx-tools");
      controller.detach();
      expect(document.querySelector(".brx-tools, .brx-switch")).toBeNull();
    });

    it("R43, D55: keeps the buttons disabled after an error, and puts them before the switch at the end of a header without actions", async () => {
      let fail = true;
      const { header, controller } = setup(async () => {
        if (fail) throw new HttpError(500, "/x");
        return rich();
      });
      await controller.setMode("rich");
      expect(document.querySelector(".brx-error")).not.toBeNull();
      expect(Array.from(header.children, (c) => c.className)).toEqual(["brx-tools", "brx-switch"]);
      expect(enabled(header)).toEqual([false, false, false]);
      fail = false;
      document.querySelector<HTMLButtonElement>(".brx-retry")?.click();
      expect(enabled(header)).toEqual([false, false, false]);
      await new Promise((r) => setTimeout(r, 0));
      expect(Array.from(header.children, (c) => c.className)).toEqual(["brx-tools", "brx-switch"]);
      expect(enabled(header)).toEqual([true, false, true]);
    });

    it("R43: keeps a click, a key, and a focus on the buttons from reaching the header (D55)", async () => {
      const { header, controller } = setup(async () => rich(), true);
      await controller.setMode("rich");
      const seen: string[] = [];
      for (const type of ["pointerdown", "mousedown", "mouseup", "click", "keydown", "focusin"]) header.addEventListener(type, () => seen.push(type));
      const button = header.querySelector<HTMLButtonElement>(".brx-width-button") as HTMLButtonElement;
      for (const type of ["pointerdown", "mousedown", "mouseup"]) button.dispatchEvent(new MouseEvent(type, { bubbles: true }));
      button.dispatchEvent(new KeyboardEvent("keydown", { bubbles: true, key: "Enter" }));
      button.dispatchEvent(new FocusEvent("focusin", { bubbles: true }));
      header.querySelector<HTMLButtonElement>(".brx-entire-button")?.click();
      expect(seen).toEqual([]);
    });

    it("R43, D55: the buttons look like Bitbucket's subtle icon buttons, and the toggle while it is on is selected", async () => {
      const style = document.createElement("style");
      style.textContent = readFileSync(join(process.cwd(), "src/ui/styles.css"), "utf8");
      document.head.append(style);
      try {
        const { header, controller } = setup(async () => rich(), true);
        await controller.setMode("rich");
        const buttons = Array.from(header.querySelectorAll<HTMLButtonElement>(".brx-tools button"));
        expect(buttons).toHaveLength(3);
        for (const b of buttons) {
          const s = getComputedStyle(b);
          expect([s.width, s.height, s.borderTopStyle, s.backgroundColor]).toEqual(["32px", "32px", "none", "rgba(0, 0, 0, 0)"]);
        }
        const toggle = header.querySelector<HTMLButtonElement>(".brx-entire-button") as HTMLButtonElement;
        toggle.click();
        // The fallback of --ds-background-selected outside Bitbucket is --brx-bg-subtle.
        expect(getComputedStyle(toggle).backgroundColor).toBe("rgb(244, 245, 247)");
      } finally {
        style.remove();
      }
    });

    it("R43: the toggle switches the entire file and shows its state, also after a mode switch and a new build", async () => {
      const { header, controller, view } = setup(async () => rich(), true);
      await controller.setMode("rich");
      const toggle = () => header.querySelector<HTMLButtonElement>(".brx-entire-button");
      expect(view()?.querySelectorAll(".brx-gap")).toHaveLength(1);
      toggle()?.click();
      expect(toggle()?.getAttribute("aria-pressed")).toBe("true");
      expect(view()?.querySelectorAll(".brx-gap")).toHaveLength(0);
      await controller.setMode("diff");
      await controller.setMode("rich");
      expect(toggle()?.getAttribute("aria-pressed")).toBe("true");
      controller.invalidate();
      await new Promise((r) => setTimeout(r, 0));
      expect(view()?.querySelectorAll(".brx-gap")).toHaveLength(0);
      expect(toggle()?.getAttribute("aria-pressed")).toBe("true");
      toggle()?.click();
      expect(toggle()?.getAttribute("aria-pressed")).toBe("false");
      expect(view()?.querySelectorAll(".brx-gap")).toHaveLength(1);
    });
  });

  it("hides only the diff lines when the body has them (R27)", async () => {
    const { root, body, controller } = setup(async () => node("view"));
    body.innerHTML = '<div>file comment form</div><div role="grid">diff lines</div>';
    const copy = root.cloneNode(true) as HTMLElement;
    copy.querySelector(".brx-switch")?.remove();
    const before = copy.outerHTML;
    await controller.setMode("rich");
    expect(body.classList.contains(HIDDEN_DIFF_CLASS)).toBe(true);
    expect(body.classList.contains(HIDDEN_BODY_CLASS)).toBe(false);
    expect(body.nextElementSibling?.classList.contains("brx-view")).toBe(true);
    await controller.setMode("diff");
    expect(body.matches(`.${HIDDEN_DIFF_CLASS}, .${HIDDEN_BODY_CLASS}`)).toBe(false);
    controller.detach();
    expect(root.outerHTML).toBe(before);
  });

  it("shows a view that loads after a layout change in that layout (R30)", async () => {
    const result = deferred<Node>();
    const { controller, view } = setup(() => result.promise);
    const pending = controller.setMode("rich");
    controller.setLayout("split");
    result.resolve(buildRichView({ ops: diffMarkdown("a b c\n", "a b d\n"), oldFile: null, newFile: null, banners: [] }));
    await pending;
    expect(view()?.querySelector(".brx-sbs")).not.toBeNull();
    controller.setLayout("unified");
    expect(view()?.querySelector(".brx-sbs")).toBeNull();
    expect(view()?.querySelector(".brx-doc")).not.toBeNull();
  });
});
