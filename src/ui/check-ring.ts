// The check ring of the build block and its tooltip (build-status-refresh
// spec B13–B15, BD18–BD20). Built with DOM methods (I2).
import type { CheckSchedule } from "../builds/refresher";
import { relativeTime, timeAhead } from "./times";

/** On each check ring. */
export const CHECK_ATTR = "data-brx-check";
export const RING_CLASS = "brx-check";
export const TOOLTIP_CLASS = "brx-tooltip";
export const TOOLTIP_ID = "brx-check-tooltip";
/** Bitbucket's tooltips show after this time over their target (BD19). */
export const TOOLTIP_DELAY_MS = 300;
/** The tooltip changes its numbers at this interval while it shows (B14). */
export const TOOLTIP_TICK_MS = 1000;

const SVG_NS = "http://www.w3.org/2000/svg";
const RADIUS = 5;
/** The length of the ring's circle, for `stroke-dasharray`. */
export const RING_LENGTH = 2 * Math.PI * RADIUS;

/** The filled part of the ring, from 0 to 1: from the last check to the planned next one; full while a check runs (B13). */
export function ringFill(schedule: CheckSchedule, now: number): number {
  if (schedule.checking) return 1;
  if (schedule.last === null || schedule.next === null) return 0;
  const total = schedule.next - schedule.last;
  if (total <= 0) return 1;
  return Math.min(1, Math.max(0, (now - schedule.last) / total));
}

/** "Checked 12 seconds ago · Next check in 48 seconds" (B14). */
export function tooltipText(schedule: CheckSchedule, now: number): string {
  if (schedule.checking || schedule.last === null) return "Checking…";
  const done = `${schedule.failed ? "Check failed" : "Checked"} ${relativeTime(schedule.last, now)}`;
  if (schedule.next === null) return done;
  return `${done} · ${schedule.next <= now ? "Next check now" : `Next check ${timeAhead(schedule.next - now)}`}`;
}

/** A ring button; a click (or Enter or Space) calls `onCheck` (B15). */
export function createRing(doc: Document, onCheck: () => void): HTMLButtonElement {
  const button = doc.createElement("button");
  button.type = "button";
  button.className = RING_CLASS;
  button.setAttribute(CHECK_ATTR, "");
  button.setAttribute("aria-label", "Check the build status now");
  const svg = doc.createElementNS(SVG_NS, "svg");
  svg.setAttribute("viewBox", "0 0 12 12");
  svg.setAttribute("aria-hidden", "true");
  const circle = (className: string) => {
    const c = doc.createElementNS(SVG_NS, "circle");
    c.setAttribute("class", className);
    c.setAttribute("cx", "6");
    c.setAttribute("cy", "6");
    c.setAttribute("r", String(RADIUS));
    return c;
  };
  const fill = circle("brx-check-fill");
  // From the top, clockwise.
  fill.setAttribute("transform", "rotate(-90 6 6)");
  fill.setAttribute("stroke-dasharray", String(RING_LENGTH));
  fill.setAttribute("stroke-dashoffset", String(RING_LENGTH));
  svg.append(circle("brx-check-track"), fill);
  button.append(svg);
  // Bitbucket's own handlers do not see the click.
  button.addEventListener("click", (event) => {
    event.preventDefault();
    event.stopPropagation();
    onCheck();
  });
  return button;
}

/**
 * Shows the progress of the schedule on a ring: the filled part now, and an
 * animation to full at the planned next check (Web Animations API, BD18).
 * Without the API (tests), the ring shows the part of now.
 */
export function showProgress(ring: Element, schedule: CheckSchedule, now: number): void {
  const fill = ring.querySelector<SVGElement>(".brx-check-fill");
  if (!fill) return;
  for (const animation of fill.getAnimations?.() ?? []) animation.cancel();
  const part = ringFill(schedule, now);
  fill.setAttribute("stroke-dashoffset", String(RING_LENGTH * (1 - part)));
  if (schedule.checking) ring.setAttribute("aria-busy", "true");
  else ring.removeAttribute("aria-busy");
  if (part >= 1 || schedule.last === null || schedule.next === null || typeof fill.animate !== "function") return;
  fill.animate([{ strokeDashoffset: String(RING_LENGTH) }, { strokeDashoffset: "0" }], {
    duration: schedule.next - schedule.last,
    delay: -(now - schedule.last),
    easing: "linear",
    fill: "forwards",
  });
}

/** One tooltip for all rings, at the end of `body` (B14, BD19). */
export function createTooltip(doc: Document, text: () => string) {
  let tip: HTMLElement | null = null;
  let anchor: Element | null = null;
  let delay: ReturnType<typeof setTimeout> | undefined;
  let ticker: ReturnType<typeof setInterval> | undefined;

  function element(): HTMLElement {
    if (!tip) {
      tip = doc.createElement("div");
      tip.className = TOOLTIP_CLASS;
      tip.id = TOOLTIP_ID;
      tip.setAttribute("role", "tooltip");
      tip.hidden = true;
    }
    if (!tip.isConnected) doc.body.append(tip);
    return tip;
  }

  /** Above the ring, centered; below it when there is no room above. */
  function position(el: HTMLElement, target: Element): void {
    const r = target.getBoundingClientRect();
    const width = el.offsetWidth;
    const height = el.offsetHeight;
    const viewWidth = doc.documentElement.clientWidth || r.right + width;
    let top = r.top - height - 6;
    if (top < 4) top = r.bottom + 6;
    const left = Math.min(Math.max(4, r.left + r.width / 2 - width / 2), Math.max(4, viewWidth - width - 4));
    el.style.setProperty("top", `${Math.round(top)}px`);
    el.style.setProperty("left", `${Math.round(left)}px`);
  }

  function update(): void {
    if (!tip || tip.hidden || !anchor) return;
    if (!anchor.isConnected) {
      hide();
      return;
    }
    tip.textContent = text();
    position(tip, anchor);
  }

  function show(target: Element): void {
    clearTimeout(delay);
    anchor = target;
    element().hidden = false;
    update();
    clearInterval(ticker);
    ticker = setInterval(update, TOOLTIP_TICK_MS);
  }

  function hide(): void {
    clearTimeout(delay);
    clearInterval(ticker);
    ticker = undefined;
    anchor = null;
    if (tip) tip.hidden = true;
  }

  return {
    /** Adds the tooltip to a ring: after TOOLTIP_DELAY_MS over it, or at once on keyboard focus. */
    attach(ring: Element): void {
      ring.setAttribute("aria-describedby", TOOLTIP_ID);
      ring.addEventListener("pointerenter", () => {
        clearTimeout(delay);
        delay = setTimeout(() => show(ring), TOOLTIP_DELAY_MS);
      });
      ring.addEventListener("pointerleave", hide);
      ring.addEventListener("focus", () => show(ring));
      ring.addEventListener("blur", hide);
    },
    /** The ring under the tooltip; null while it does not show. */
    get anchor(): Element | null {
      return tip && !tip.hidden ? anchor : null;
    },
    /** Moves a showing tooltip to the ring that replaces its ring after a render; hides it without one. */
    retarget(ring: Element | null): void {
      if (!tip || tip.hidden) return;
      if (ring) show(ring);
      else hide();
    },
    update,
    hide,
    remove(): void {
      hide();
      tip?.remove();
      tip = null;
    },
  };
}
