// Per-card state machine (spec R12, R13): the last mode request wins, results of
// older requests are dropped, and failures are never cached.
import { HttpError, NetworkError, TooLargeError } from "../bitbucket/api";
import { hasDiffLines, type Card } from "../bitbucket/dom";
import { isEntireFile, setEntireFile } from "./gaps";
import { applyLayout, copyRichView, type Layout } from "./side-by-side";
import type { Mode, ModeSwitch } from "./switch";
import { createViewTools, type ViewTools } from "./views";

/** Hides the whole diff body; used only when the diff lines are not found. */
export const HIDDEN_BODY_CLASS = "brx-body-hidden";
/** Hides only the diff lines, so file-level comments and their form stay visible (spec R27). */
export const HIDDEN_DIFF_CLASS = "brx-diff-hidden";

export class LfsError extends Error {
  override name = "LfsError";
}

export class ForkError extends Error {
  override name = "ForkError";
}

export type Loader = (signal: AbortSignal) => Promise<Node>;

/** Card message and whether Retry can help (spec "Error Behavior"). */
export function describeError(err: unknown, shortHash?: string): { text: string; retry: boolean } {
  if (err instanceof HttpError) {
    if (err.status === 401 || err.status === 403) {
      return { text: "Bitbucket did not allow access. Sign in again or check your repository access.", retry: true };
    }
    if (err.status === 404 && err.url.includes("/src/")) {
      return { text: `File not found at commit ${shortHash ?? "?"}.`, retry: true };
    }
    return { text: `Could not load pull request data (HTTP ${err.status}).`, retry: true };
  }
  if (err instanceof NetworkError) return { text: "Network error. Check your connection.", retry: true };
  if (err instanceof TooLargeError) {
    return { text: `File is too large to render (${(err.bytes / (1024 * 1024)).toFixed(1)} MiB).`, retry: false };
  }
  if (err instanceof LfsError) return { text: "File is stored in Git LFS and is not rendered.", retry: false };
  if (err instanceof ForkError) return { text: "Pull requests from forks are not supported yet.", retry: false };
  return { text: "Could not render this file.", retry: true };
}

export class CardController {
  mode: Mode = "diff";
  layout: Layout = "unified";
  private requestId = 0;
  private abort: AbortController | null = null;
  private cached: Node | null = null;
  /** The entire-file state of a view that is built again (spec R29). */
  private entire = false;
  private readonly view: HTMLElement;
  /** The buttons of the rich view in the file header, before the switch (spec R43, D55). */
  private readonly tools: ViewTools;
  private readonly bodyHadClass: boolean;

  constructor(
    readonly card: Card,
    private readonly modeSwitch: ModeSwitch,
    private readonly load: Loader,
  ) {
    this.bodyHadClass = card.body.hasAttribute("class");
    // The view is in the card only in Rich diff mode (invariant I1).
    this.view = card.root.ownerDocument.createElement("div");
    this.view.className = "brx-view";
    this.tools = createViewTools(card.root.ownerDocument, () => (this.cached instanceof Element ? this.cached : null), { entire: true, nav: false, header: true });
    // Between the "Viewed" checkbox and the comment button (D22).
    if (card.actions) card.actions.prepend(modeSwitch.root);
    else card.header.append(modeSwitch.root);
  }

  get attached(): boolean {
    return this.card.root.isConnected && this.modeSwitch.root.isConnected;
  }

  async setMode(mode: Mode): Promise<void> {
    const id = ++this.requestId;
    this.abort?.abort();
    this.abort = null;
    this.mode = mode;
    this.modeSwitch.setActive(mode);

    if (mode === "diff") {
      this.showDiff();
      return;
    }
    if (!this.card.body.classList.contains(HIDDEN_DIFF_CLASS) && !this.card.body.classList.contains(HIDDEN_BODY_CLASS)) {
      this.card.body.classList.add(hasDiffLines(this.card.body) ? HIDDEN_DIFF_CLASS : HIDDEN_BODY_CLASS);
    }
    if (!this.view.isConnected) this.card.body.after(this.view);
    // At once, also on a file switch: disabled until the view has rendered (R43, D55).
    this.showTools();

    if (this.cached) {
      this.view.replaceChildren(this.cached);
      return;
    }

    const controller = new AbortController();
    this.abort = controller;
    this.view.replaceChildren(this.message("Rendering…", "brx-loading"));
    try {
      const node = await this.load(controller.signal);
      if (id !== this.requestId) return;
      if (this.entire && node instanceof Element) setEntireFile(node, true);
      applyLayout(node, this.layout);
      this.cached = node;
      this.view.replaceChildren(node);
      this.tools.sync();
    } catch (err) {
      if (id !== this.requestId || controller.signal.aborted) return;
      const { text, retry } = describeError(err);
      if (!(err instanceof Error) || !["HttpError", "NetworkError", "TooLargeError", "LfsError", "ForkError"].includes(err.name)) {
        console.error("[brx] render failed", err);
      }
      const box = this.message(text, "brx-error");
      if (retry) {
        const button = this.view.ownerDocument.createElement("button");
        button.type = "button";
        button.className = "brx-retry";
        button.textContent = "Retry";
        button.addEventListener("click", () => void this.setMode(mode));
        box.append(" ", button);
      }
      this.view.replaceChildren(box);
    } finally {
      if (this.abort === controller) this.abort = null;
    }
  }

  /**
   * A new rich view of the file that shows the entire file, for Bitbucket's
   * modal of "View entire file" (spec R29); null while the view has not loaded.
   */
  entireFileView(): HTMLElement | null {
    const view = this.cached && copyRichView(this.cached);
    if (view) setEntireFile(view, true);
    return view;
  }

  /** Follows Bitbucket's unified or side-by-side diff of this file (spec R30). */
  setLayout(layout: Layout): void {
    if (layout === this.layout) return;
    this.layout = layout;
    if (this.cached) applyLayout(this.cached, layout);
  }

  /** Drops the cached view, for example after the PR got new commits. The new view keeps the entire-file state. */
  invalidate(): void {
    if (this.cached instanceof Element) this.entire = isEntireFile(this.cached);
    this.cached = null;
    if (this.mode !== "diff") void this.setMode(this.mode);
  }

  detach(): void {
    this.requestId++;
    this.abort?.abort();
    this.showDiff();
    this.modeSwitch.root.remove();
  }

  /**
   * Puts the buttons before the switch, so the switch keeps its place when they
   * show (R43, D55). They are disabled while the card has no rendered view.
   */
  private showTools(): void {
    if (this.tools.root.nextElementSibling !== this.modeSwitch.root) this.modeSwitch.root.before(this.tools.root);
    this.tools.sync();
  }

  private showDiff(): void {
    this.tools.root.remove();
    this.card.body.classList.remove(HIDDEN_BODY_CLASS, HIDDEN_DIFF_CLASS);
    if (!this.bodyHadClass && this.card.body.classList.length === 0) this.card.body.removeAttribute("class");
    this.view.replaceChildren();
    this.view.remove();
  }

  private message(text: string, className: string): HTMLElement {
    const box = this.view.ownerDocument.createElement("div");
    box.className = className;
    box.textContent = text;
    return box;
  }
}
