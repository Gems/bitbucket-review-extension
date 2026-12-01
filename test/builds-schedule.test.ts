import { describe, expect, it } from "vitest";
import { dueTime, marks, type Summary } from "../src/builds/schedule";
import { addSample, evict, EVICT_MS, hasBuild, MAX_SAMPLES, memoryStatsStore, parseStats, statsKey, summarize, type StatsEntry } from "../src/builds/stats";

const S = 1_000_000;
const sec = (s: number) => s * 1000;
const summary = (min: number, median: number, mean: number, max: number): Summary => ({ min, median, mean, max, count: 5 });

/** All checks from `first` on, while each check runs exactly at its due time. */
function checks(start: number, s: Summary | null, first: number, until: number): number[] {
  const times: number[] = [];
  let last = first;
  while (last < until) {
    last = dueTime(start, s, last);
    times.push((last - start) / 1000);
  }
  return times;
}

describe("schedule (B6–B8)", () => {
  it("follows the example of B7", () => {
    const s = summary(78, 95, 110, 208);
    expect(checks(S, s, S, S + sec(900))).toEqual([60, 78, 95, 110, 170, 208, 238, 298, 418, 658, 898, 1138]);
    // The mean 100 is less than 10 s after the median 95, so its mark is dropped.
    expect(checks(S, summary(78, 95, 100, 208), S, S + sec(300))).toEqual([60, 78, 95, 155, 208, 238, 298, 418]);
  });

  it("drops a mark less than 10 s after the previous one and sorts the marks", () => {
    expect(marks(summary(60, 65, 62, 120))).toEqual([sec(60), sec(120)]);
    expect(marks(summary(60, 100, 80, 120))).toEqual([sec(60), sec(80), sec(100), sec(120)]);
    expect(marks(summary(90, 90, 90, 90))).toEqual([sec(90)]);
  });

  it("with one sample, checks at the cap, at the duration, and then on the tail", () => {
    expect(checks(S, summary(90, 90, 90, 90), S, S + sec(400))).toEqual([60, 90, 120, 180, 300, 540]);
  });

  it("caps the time to a mark at one minute after the last check", () => {
    const s = summary(300, 300, 300, 300);
    expect(dueTime(S, s, S + sec(10))).toBe(S + sec(70));
    expect(dueTime(S, s, S + sec(250))).toBe(S + sec(300));
  });

  it("continues on the tail when the page opens after max", () => {
    const s = summary(78, 95, 100, 208);
    expect(dueTime(S, s, S + sec(600))).toBe(S + sec(658));
    expect(dueTime(S, s, S + sec(658))).toBe(S + sec(898));
    expect(dueTime(S, s, S + sec(5000))).toBe(S + sec(5218));
  });

  it("without statistics, checks every minute up to 10 minutes, then every 4 minutes (B8)", () => {
    expect(checks(S, null, S, S + sec(1200))).toEqual([60, 120, 180, 240, 300, 360, 420, 480, 540, 600, 840, 1080, 1320]);
    expect(dueTime(S, null, S + sec(125))).toBe(S + sec(180));
    expect(dueTime(S, null, S + sec(700))).toBe(S + sec(840));
  });

  it("gives a time after the run start when the clock is behind it", () => {
    expect(dueTime(S, null, S - sec(30))).toBe(S + sec(60));
    expect(dueTime(S, summary(78, 95, 100, 208), S - sec(30))).toBe(S + sec(30));
  });
});

describe("stats (B9)", () => {
  const sample = (build: number, seconds: number, at = build * 1000) => ({ build, seconds, at });

  it("summarizes an odd and an even number of durations", () => {
    const odd: StatsEntry = { samples: [sample(1, 80), sample(2, 100), sample(3, 90)], updated: 0 };
    expect(summarize(odd)).toEqual({ min: 80, median: 90, mean: 90, max: 100, count: 3 });
    const even: StatsEntry = { samples: [sample(1, 80), sample(2, 100), sample(3, 90), sample(4, 130)], updated: 0 };
    expect(summarize(even)).toEqual({ min: 80, median: 95, mean: 100, max: 130, count: 4 });
    expect(summarize(null)).toBeNull();
    expect(summarize({ samples: [], updated: 0 })).toBeNull();
  });

  it("keeps one sample per build number and the newest MAX_SAMPLES", () => {
    let entry: StatsEntry | null = null;
    for (let b = 1; b <= MAX_SAMPLES + 5; b++) entry = addSample(entry, sample(b, b), 500);
    expect(entry?.samples).toHaveLength(MAX_SAMPLES);
    expect(entry?.samples[0]?.build).toBe(6);
    const again = addSample(entry, sample(25, 999), 900);
    expect(again).toBe(entry);
    expect(hasBuild(entry, 25)).toBe(true);
    expect(hasBuild(entry, 5)).toBe(false);
  });

  it("removes keys that were not updated for 90 days", () => {
    const now = EVICT_MS * 2;
    const stats = { old: { samples: [sample(1, 1)], updated: now - EVICT_MS }, fresh: { samples: [sample(2, 2)], updated: now - 1 } };
    expect(Object.keys(evict(stats, now))).toEqual(["fresh"]);
  });

  it("makes the key from the repository, the selector, and the destination of a PR run", () => {
    const pr = statsKey({ fullName: "ws/repo", selectorType: "pull-requests", selectorPattern: "**", destination: "pre-release/27.0" });
    const other = statsKey({ fullName: "ws/repo", selectorType: "pull-requests", selectorPattern: "**", destination: "releases/26.2" });
    expect(pr).not.toBe(other);
    expect(statsKey({ fullName: "ws/repo", selectorType: "branches", selectorPattern: "main", destination: null })).toBe("ws/repo\u0000branches\u0000main\u0000");
  });

  it("drops stored values without the expected shape", () => {
    expect(parseStats(null)).toEqual({});
    expect(parseStats("x")).toEqual({});
    expect(
      parseStats({
        a: { samples: [sample(1, 10), { build: "2", seconds: 5, at: 1 }, null, { build: 3, seconds: -1, at: 1 }], updated: 7 },
        b: { samples: "x", updated: 1 },
        c: { samples: [], updated: 1 },
      }),
    ).toEqual({ a: { samples: [sample(1, 10)], updated: 7 } });
  });

  it("keeps samples in a memory store", async () => {
    const store = memoryStatsStore();
    const entry = await store.save("k", sample(1, 80), 10);
    expect(entry).toEqual({ samples: [sample(1, 80)], updated: 10 });
    expect(await store.load()).toEqual({ k: entry });
  });
});
