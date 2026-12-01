// Relative and full times of the build block, as Bitbucket writes them
// (build-status-refresh spec B1, B12, B14).

const RELATIVE = new Intl.RelativeTimeFormat("en", { numeric: "always" });
const UNITS: Array<[Intl.RelativeTimeFormatUnit, number]> = [
  ["day", 86_400_000],
  ["hour", 3_600_000],
  ["minute", 60_000],
];
/** Below one minute, a time changes every 5 seconds, not every second (B12). */
export const SECONDS_STEP_MS = 5000;

/** "23 seconds ago", "5 minutes ago", "20 hours ago", as Bitbucket writes them. */
export function relativeTime(time: number, now: number): string {
  const elapsed = Math.max(0, now - time);
  for (const [unit, ms] of UNITS) {
    if (elapsed >= ms) return RELATIVE.format(-Math.floor(elapsed / ms), unit);
  }
  return RELATIVE.format(-Math.floor(elapsed / 1000), "second");
}

/** "in 48 seconds" below one minute, else "in 4 minutes" (rounded), for a time ahead (B14). */
export function timeAhead(ms: number): string {
  const seconds = Math.max(1, Math.ceil(ms / 1000));
  return seconds < 60 ? RELATIVE.format(seconds, "second") : RELATIVE.format(Math.round(seconds / 60), "minute");
}

/**
 * The time at which a relative time is shown again after `now`: every 5 seconds
 * below one minute (at 5, 10, … seconds after the time), then at the next full
 * minute, hour, or day (B12).
 */
export function nextChange(time: number, now: number): number {
  const elapsed = Math.max(0, now - time);
  const unit = UNITS.find(([, ms]) => elapsed >= ms)?.[1] ?? SECONDS_STEP_MS;
  return time + (Math.floor(elapsed / unit) + 1) * unit;
}

const FULL_TIME = new Intl.DateTimeFormat("en-US", { dateStyle: "long", timeStyle: "long" });

/** Bitbucket's title of a time: "November 30, 2026 at 2:29:48 PM GMT+1" (checked on 2026-12-01). */
export function fullTime(time: number): string {
  return FULL_TIME.format(new Date(time));
}
