// Durations of successful Pipelines runs per key (spec B9, BD5, BD11). Pure,
// except memoryStatsStore, which keeps the data for one page without storage.
import type { Summary } from "./schedule";

/** The number of durations kept per key. */
export const MAX_SAMPLES = 20;
/** A key that was not updated for this time is removed. */
export const EVICT_MS = 90 * 24 * 60 * 60 * 1000;

/** One successful run: its build number, its duration in seconds, and its completion time. */
export type Sample = { build: number; seconds: number; at: number };
export type StatsEntry = { samples: Sample[]; updated: number };
export type BuildStats = Record<string, StatsEntry>;

/** Where the statistics are kept: storage.local in the extension (settings.ts), memory in tests. */
export type StatsStore = {
  load(): Promise<BuildStats>;
  /** Adds the sample to its key and returns the new entry; null when the store failed. */
  save(key: string, sample: Sample, now: number): Promise<StatsEntry | null>;
};

/** The fields of a run that make its key. */
export type RunTarget = {
  fullName: string;
  selectorType: string | null;
  selectorPattern: string | null;
  /** The destination branch of a PR run; null for other runs. */
  destination: string | null;
};

/** The key of a run: repository, selector type and pattern, and the destination branch of a PR run (BD11). */
export function statsKey(target: RunTarget): string {
  return [target.fullName, target.selectorType ?? "", target.selectorPattern ?? "", target.destination ?? ""].join("\u0000");
}

export function hasBuild(entry: StatsEntry | null | undefined, build: number): boolean {
  return entry?.samples.some((s) => s.build === build) ?? false;
}

/** Adds a sample, once per build number, and keeps the newest MAX_SAMPLES by completion time. */
export function addSample(entry: StatsEntry | null | undefined, sample: Sample, now: number): StatsEntry {
  if (entry && hasBuild(entry, sample.build)) return entry;
  const samples = [...(entry?.samples ?? []), sample].sort((a, b) => a.at - b.at).slice(-MAX_SAMPLES);
  return { samples, updated: now };
}

/** Removes the keys that were not updated for EVICT_MS. */
export function evict(stats: BuildStats, now: number): BuildStats {
  return Object.fromEntries(Object.entries(stats).filter(([, entry]) => now - entry.updated < EVICT_MS));
}

export function summarize(entry: StatsEntry | null | undefined): Summary | null {
  const values = (entry?.samples ?? []).map((s) => s.seconds).sort((a, b) => a - b);
  const count = values.length;
  const at = (i: number) => values[i] ?? 0;
  if (count === 0) return null;
  const mid = Math.floor(count / 2);
  const median = count % 2 === 1 ? at(mid) : (at(mid - 1) + at(mid)) / 2;
  const mean = values.reduce((sum, v) => sum + v, 0) / count;
  return { min: at(0), median, mean, max: at(count - 1), count };
}

const isNumber = (value: unknown): value is number => typeof value === "number" && Number.isFinite(value);

/** Reads stored statistics; drops every part that does not have the expected shape. */
export function parseStats(value: unknown): BuildStats {
  if (typeof value !== "object" || value === null) return {};
  const stats: BuildStats = {};
  for (const [key, raw] of Object.entries(value as Record<string, unknown>)) {
    const entry = raw as Partial<StatsEntry> | null;
    if (!entry || !isNumber(entry.updated) || !Array.isArray(entry.samples)) continue;
    const samples = entry.samples.filter(
      (s: Partial<Sample> | null): s is Sample => !!s && isNumber(s.build) && isNumber(s.seconds) && s.seconds >= 0 && isNumber(s.at),
    );
    if (samples.length > 0) stats[key] = { samples: samples.slice(-MAX_SAMPLES), updated: entry.updated };
  }
  return stats;
}

/** A store that keeps the statistics in memory only. */
export function memoryStatsStore(initial: BuildStats = {}): StatsStore & { data: BuildStats } {
  const store = {
    data: { ...initial },
    async load() {
      return { ...store.data };
    },
    async save(key: string, sample: Sample, now: number) {
      const entry = addSample(store.data[key], sample, now);
      store.data = { ...evict(store.data, now), [key]: entry };
      return entry;
    },
  };
  return store;
}
