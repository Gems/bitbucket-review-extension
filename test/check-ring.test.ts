import { describe, expect, it } from "vitest";
import { ringFill, tooltipText } from "../src/ui/check-ring";
import { timeAhead } from "../src/ui/times";

const S = Date.parse("2026-11-30T15:00:00Z");
const schedule = (extra: Partial<Parameters<typeof ringFill>[0]> = {}) => ({ last: S, next: S + 60_000, checking: false, failed: false, ...extra });

describe("check ring (B13)", () => {
  it("fills from the last check to the next one, and is full while a check runs", () => {
    expect(ringFill(schedule(), S)).toBe(0);
    expect(ringFill(schedule(), S + 30_000)).toBe(0.5);
    expect(ringFill(schedule(), S + 90_000)).toBe(1);
    expect(ringFill(schedule({ checking: true }), S)).toBe(1);
    expect(ringFill(schedule({ next: null }), S + 30_000)).toBe(0);
    expect(ringFill(schedule({ last: null }), S + 30_000)).toBe(0);
    expect(ringFill(schedule({ next: S }), S)).toBe(1);
  });
});

describe("ring tooltip (B14)", () => {
  it("tells the time since the last check and to the next one", () => {
    expect(tooltipText(schedule(), S + 12_000)).toBe("Checked 12 seconds ago · Next check in 48 seconds");
    expect(tooltipText(schedule({ next: S + 300_000 }), S + 60_000)).toBe("Checked 1 minute ago · Next check in 4 minutes");
    expect(tooltipText(schedule({ failed: true }), S + 5000)).toBe("Check failed 5 seconds ago · Next check in 55 seconds");
    expect(tooltipText(schedule(), S + 60_000)).toBe("Checked 1 minute ago · Next check now");
    expect(tooltipText(schedule({ checking: true }), S)).toBe("Checking…");
    expect(tooltipText(schedule({ last: null }), S)).toBe("Checking…");
    expect(tooltipText(schedule({ next: null }), S + 2000)).toBe("Checked 2 seconds ago");
  });

  it("writes a time ahead in seconds below one minute, else in minutes", () => {
    expect(timeAhead(48_000)).toBe("in 48 seconds");
    expect(timeAhead(200)).toBe("in 1 second");
    expect(timeAhead(59_500)).toBe("in 60 seconds".replace("60 seconds", "1 minute"));
    expect(timeAhead(150_000)).toBe("in 3 minutes");
  });
});
