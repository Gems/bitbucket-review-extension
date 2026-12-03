import { afterEach, describe, expect, it } from "vitest";
import { EVICT_MS } from "../src/builds/stats";
import { loadBuildIcons, loadBuildStats, loadMode, loadTextWidth, saveBuildIcons, saveBuildSample, saveMode, saveTextWidth } from "../src/settings";

function fakeStorage(initial: Record<string, unknown> = {}) {
  const data = { ...initial };
  const local = {
    get: async (key: string) => (key in data ? { [key]: data[key] } : {}),
    set: async (items: Record<string, unknown>) => void Object.assign(data, items),
  };
  (globalThis as Record<string, unknown>)["chrome"] = { storage: { local } };
  return data;
}

describe("settings (R21)", () => {
  afterEach(() => {
    delete (globalThis as Record<string, unknown>)["chrome"];
  });

  it("loads the saved mode and accepts only known values", async () => {
    fakeStorage({ mode: "rich" });
    expect(await loadMode()).toBe("rich");
    fakeStorage({ mode: "split" });
    expect(await loadMode()).toBe("diff");
  });

  it("saves the mode", async () => {
    const data = fakeStorage();
    saveMode("rich");
    await Promise.resolve();
    expect(data["mode"]).toBe("rich");
  });

  it("starts in Diff mode without extension storage", async () => {
    expect(await loadMode()).toBe("diff");
    expect(() => saveMode("rich")).not.toThrow();
  });
});

describe("text width (R41)", () => {
  afterEach(() => {
    delete (globalThis as Record<string, unknown>)["chrome"];
  });

  it("R41: loads the saved width and accepts only steps", async () => {
    fakeStorage({ textWidth: 100 });
    expect(await loadTextWidth()).toBe(100);
    fakeStorage({ textWidth: 90 });
    expect(await loadTextWidth()).toBeNull();
  });

  it("R41: saves the width, also full width", async () => {
    const data = fakeStorage();
    saveTextWidth(85);
    await Promise.resolve();
    expect(data["textWidth"]).toBe(85);
    saveTextWidth(null);
    await Promise.resolve();
    expect(data["textWidth"]).toBeNull();
  });

  it("R41: gives full width without extension storage", async () => {
    expect(await loadTextWidth()).toBeNull();
    expect(() => saveTextWidth(70)).not.toThrow();
  });
});

describe("build statistics (B9, BI3)", () => {
  afterEach(() => {
    delete (globalThis as Record<string, unknown>)["chrome"];
  });

  it("saves a sample, keeps one per build, and removes old keys", async () => {
    const data = fakeStorage({ buildStats: { old: { samples: [{ build: 1, seconds: 5, at: 1 }], updated: 0 } } });
    const now = EVICT_MS + 10;
    const entry = await saveBuildSample("k", { build: 7, seconds: 80.4, at: 100 }, now);
    expect(entry).toEqual({ samples: [{ build: 7, seconds: 80.4, at: 100 }], updated: now });
    await saveBuildSample("k", { build: 7, seconds: 99, at: 200 }, now + 1);
    expect(data["buildStats"]).toEqual({ k: { samples: [{ build: 7, seconds: 80.4, at: 100 }], updated: now } });
    expect(await loadBuildStats()).toEqual({ k: { samples: [{ build: 7, seconds: 80.4, at: 100 }], updated: now } });
  });

  it("works without extension storage", async () => {
    expect(await loadBuildStats()).toEqual({});
    expect(await saveBuildSample("k", { build: 1, seconds: 1, at: 1 }, 1)).toBeNull();
  });

  it("gives empty statistics when storage fails", async () => {
    (globalThis as Record<string, unknown>)["chrome"] = {
      storage: { local: { get: async () => Promise.reject(new Error("x")), set: async () => undefined } },
    };
    expect(await loadBuildStats()).toEqual({});
    expect(await saveBuildSample("k", { build: 1, seconds: 1, at: 1 }, 1)).toBeNull();
  });
});

describe("build icons (BD14)", () => {
  afterEach(() => {
    delete (globalThis as Record<string, unknown>)["chrome"];
  });

  it("saves the icons and loads only valid ones", async () => {
    const data = fakeStorage();
    const icon = { color: "var(--ds-icon-success, #6A9A23)", viewBox: "-4 -4 24 24", paths: [{ d: "M8 0a8 8 0 1 1 0 16z", fillRule: null, clipRule: null }] };
    saveBuildIcons({ successful: icon });
    await Promise.resolve();
    expect(data["buildIcons"]).toEqual({ successful: icon });
    expect(await loadBuildIcons()).toEqual({ successful: icon });
    fakeStorage({ buildIcons: { successful: { ...icon, color: "url(x)" } } });
    expect(await loadBuildIcons()).toEqual({});
  });

  it("works without extension storage", async () => {
    expect(await loadBuildIcons()).toEqual({});
    expect(() => saveBuildIcons({})).not.toThrow();
  });
});
