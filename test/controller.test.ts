import { beforeEach, describe, expect, it } from "vitest";
import { HttpError } from "../src/bitbucket/api";
import { diffMarkdown } from "../src/markdown/blocks";
import { CardController, HIDDEN_BODY_CLASS, HIDDEN_DIFF_CLASS, type Loader } from "../src/ui/controller";
import { buildRichView } from "../src/ui/side-by-side";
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
    expect(Array.from(actions?.querySelectorAll(".brx-switch-button") ?? [], (b) => b.getAttribute("aria-label"))).toEqual(["Diff", "Rich diff"]);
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
    expect(copy?.querySelector(".brx-entire-button")?.getAttribute("aria-pressed")).toBe("true");
    // The card keeps its own view with the changes and their context.
    expect(copy?.isConnected).toBe(false);
    expect(view()?.querySelectorAll(".brx-gap")).toHaveLength(1);
    expect(view()?.querySelector(".brx-entire-button")?.getAttribute("aria-pressed")).toBe("false");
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
