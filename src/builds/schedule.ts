// Due time of the next status check of one build (spec B6–B8, BD7, BD8).
// Pure: all times are milliseconds since the epoch; durations in a summary are seconds.

export const SECOND_MS = 1000;
export const MINUTE_MS = 60 * SECOND_MS;
/** A mark less than this after the previous mark is dropped (B7). */
export const MERGE_MS = 10 * SECOND_MS;
/** The longest time between two checks while a mark is ahead (B7). */
export const CAP_MS = MINUTE_MS;
/** The steps of the tail after max; the last step repeats (B7). */
export const TAIL_STEPS_MS = [30 * SECOND_MS, MINUTE_MS, 2 * MINUTE_MS, 4 * MINUTE_MS] as const;
/** Without statistics: a check every minute up to 10 minutes, then every 4 minutes (B8). */
export const NO_STATS_STEP_MS = MINUTE_MS;
export const NO_STATS_DENSE_MS = 10 * MINUTE_MS;
export const SLOW_STEP_MS = 4 * MINUTE_MS;

/** Statistics of the durations of one key, in seconds (B9). */
export type Summary = { min: number; median: number; mean: number; max: number; count: number };

/** The marks after the run start, in ms: min, median, mean, max in ascending order, without a mark less than MERGE_MS after the previous one. */
export function marks(summary: Summary): number[] {
  const sorted = [summary.min, summary.median, summary.mean, summary.max].map((s) => s * SECOND_MS).sort((a, b) => a - b);
  const kept: number[] = [];
  for (const mark of sorted) {
    const last = kept.at(-1);
    if (last === undefined || mark - last >= MERGE_MS) kept.push(mark);
  }
  return kept;
}

/** The first time of the series `from + step × j` (j ≥ 1) after `after`. */
function nextInSeries(from: number, step: number, after: number): number {
  const j = Math.max(1, Math.floor((after - from) / step) + 1);
  return from + step * j;
}

/** The due time of the next check of a build that started at `start`, after the check at `lastCheck`. */
export function dueTime(start: number, summary: Summary | null, lastCheck: number): number {
  if (!summary) {
    if (lastCheck - start < NO_STATS_DENSE_MS) return nextInSeries(start, NO_STATS_STEP_MS, lastCheck);
    return nextInSeries(start + NO_STATS_DENSE_MS, SLOW_STEP_MS, lastCheck);
  }
  const ahead = marks(summary)
    .map((mark) => start + mark)
    .find((time) => time > lastCheck);
  if (ahead !== undefined) return Math.min(ahead, lastCheck + CAP_MS);
  let tail = start + summary.max * SECOND_MS;
  for (const step of TAIL_STEPS_MS) {
    tail += step;
    if (tail > lastCheck) return tail;
  }
  return nextInSeries(tail, SLOW_STEP_MS, lastCheck);
}
