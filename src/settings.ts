// The selected mode and text width, kept after a page reload (spec R21, R41,
// invariant I7), the build statistics, and the state icons of the build card
// (build-status-refresh spec B9, BD12, BD14).
// The only module that uses an extension API: storage.local, which pages cannot read.
import { addSample, evict, parseStats, type BuildStats, type Sample, type StatsEntry, type StatsStore } from "./builds/stats";
import { parseIcons, type IconStore, type Icons } from "./ui/build-block";
import type { Mode } from "./ui/switch";
import { parseTextWidth, type TextWidth } from "./ui/text-width";

type StorageArea = {
  get(key: string): Promise<Record<string, unknown>>;
  set(items: Record<string, unknown>): Promise<void>;
};
type ExtensionApi = { storage?: { local?: StorageArea } };

declare const browser: ExtensionApi | undefined;
declare const chrome: ExtensionApi | undefined;

const MODE_KEY = "mode";

function storage(): StorageArea | null {
  // Firefox and Safari have `browser`; Chrome has `chrome`. Both return promises in Manifest V3.
  const api = typeof browser !== "undefined" ? browser : typeof chrome !== "undefined" ? chrome : undefined;
  return api?.storage?.local ?? null;
}

/** The saved mode; Diff when nothing is saved or storage fails. */
export async function loadMode(): Promise<Mode> {
  try {
    const value = (await storage()?.get(MODE_KEY))?.[MODE_KEY];
    return value === "rich" ? "rich" : "diff";
  } catch {
    return "diff";
  }
}

export function saveMode(mode: Mode): void {
  storage()
    ?.set({ [MODE_KEY]: mode })
    .catch(() => undefined);
}

const TEXT_WIDTH_KEY = "textWidth";

/** The saved text width of the rich diff (R41); full width when nothing is saved or storage fails. */
export async function loadTextWidth(): Promise<TextWidth> {
  try {
    return parseTextWidth((await storage()?.get(TEXT_WIDTH_KEY))?.[TEXT_WIDTH_KEY]);
  } catch {
    return null;
  }
}

export function saveTextWidth(width: TextWidth): void {
  storage()
    ?.set({ [TEXT_WIDTH_KEY]: width })
    .catch(() => undefined);
}

const BUILD_STATS_KEY = "buildStats";

/** The saved build statistics; empty when nothing is saved or storage fails. */
export async function loadBuildStats(): Promise<BuildStats> {
  try {
    return parseStats((await storage()?.get(BUILD_STATS_KEY))?.[BUILD_STATS_KEY]);
  } catch {
    return {};
  }
}

/** Adds a sample to its key, removes old keys, and saves; null when storage is missing or fails. */
export async function saveBuildSample(key: string, sample: Sample, now: number): Promise<StatsEntry | null> {
  const area = storage();
  if (!area) return null;
  try {
    const stats = parseStats((await area.get(BUILD_STATS_KEY))[BUILD_STATS_KEY]);
    const entry = addSample(stats[key], sample, now);
    await area.set({ [BUILD_STATS_KEY]: { ...evict(stats, now), [key]: entry } });
    return entry;
  } catch {
    return null;
  }
}

export const buildStatsStore: StatsStore = { load: loadBuildStats, save: saveBuildSample };

const BUILD_ICONS_KEY = "buildIcons";

/** The state icons learned from Bitbucket's build card (build-status-refresh BD14); empty when nothing is saved or storage fails. */
export async function loadBuildIcons(): Promise<Icons> {
  try {
    return parseIcons((await storage()?.get(BUILD_ICONS_KEY))?.[BUILD_ICONS_KEY]);
  } catch {
    return {};
  }
}

export function saveBuildIcons(icons: Icons): void {
  storage()
    ?.set({ [BUILD_ICONS_KEY]: icons })
    .catch(() => undefined);
}

export const buildIconStore: IconStore = { load: loadBuildIcons, save: saveBuildIcons };
