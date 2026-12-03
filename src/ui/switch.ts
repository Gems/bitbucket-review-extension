// Diff / Rich diff switch in the header of a Markdown file card (spec R5, D22).

export type Mode = "diff" | "rich";

export const MODE_LABELS: Record<Mode, string> = {
  diff: "Diff",
  rich: "Rich diff",
};

export type ModeSwitch = {
  root: HTMLElement;
  setActive(mode: Mode): void;
};

/**
 * The order of the buttons: Rich diff first, next to the buttons at its left
 * that act on the rich diff (R43), then Diff (spec R5, D22).
 */
const MODE_ORDER: Mode[] = ["rich", "diff"];

const SVG_NS = "http://www.w3.org/2000/svg";

/** Stroke paths of the 16 × 16 icons: angle brackets for the diff, a page for the rich diff. */
const ICON_PATHS: Record<Mode, string[]> = {
  diff: ["M5.5 4.5 2 8l3.5 3.5", "M10.5 4.5 14 8l-3.5 3.5"],
  rich: ["M3.75 1.75h5.5l3 3v9.5h-8.5z", "M9.25 1.75v3h3", "M6 8.5h4", "M6 11h4"],
};

/**
 * Bitbucket's file header collapses the file on these events. The switch and
 * the buttons of a rich view in the header (R43) keep them, so a click on
 * one of their buttons does not collapse the file.
 */
const KEPT_EVENTS = ["pointerdown", "pointerup", "mousedown", "mouseup", "click", "keydown", "keyup", "focusin"] as const;

/** Keeps the events of KEPT_EVENTS inside `root`, so they do not reach Bitbucket's file header. */
export function keepHeaderEvents(root: HTMLElement): void {
  for (const type of KEPT_EVENTS) root.addEventListener(type, (event) => event.stopPropagation());
}

/** A 16 × 16 icon of stroke paths; styles.css gives the strokes their color and width. */
export function strokeIcon(doc: Document, paths: string[]): SVGSVGElement {
  const svg = doc.createElementNS(SVG_NS, "svg");
  svg.setAttribute("viewBox", "0 0 16 16");
  svg.setAttribute("width", "16");
  svg.setAttribute("height", "16");
  svg.setAttribute("aria-hidden", "true");
  svg.setAttribute("focusable", "false");
  for (const d of paths) {
    const path = doc.createElementNS(SVG_NS, "path");
    path.setAttribute("d", d);
    svg.append(path);
  }
  return svg;
}

function icon(doc: Document, mode: Mode): SVGSVGElement {
  return strokeIcon(doc, ICON_PATHS[mode]);
}

export function createModeSwitch(doc: Document, onSelect: (mode: Mode) => void): ModeSwitch {
  const root = doc.createElement("div");
  root.className = "brx-switch";
  root.setAttribute("role", "group");
  root.setAttribute("aria-label", "Markdown view");
  keepHeaderEvents(root);

  const buttons = new Map<Mode, HTMLButtonElement>();
  for (const mode of MODE_ORDER) {
    const b = doc.createElement("button");
    b.type = "button";
    b.className = "brx-switch-button";
    b.dataset["mode"] = mode;
    b.title = MODE_LABELS[mode];
    b.setAttribute("aria-label", MODE_LABELS[mode]);
    b.append(icon(doc, mode));
    b.addEventListener("click", () => onSelect(mode));
    buttons.set(mode, b);
    root.append(b);
  }

  const setActive = (mode: Mode) => {
    for (const [m, b] of buttons) b.setAttribute("aria-pressed", String(m === mode));
  };
  setActive("diff");
  return { root, setActive };
}
