import { describe, expect, it } from "vitest";

import { dateAxisTicks } from "./dateAxisSplits";

const at = (y: number, mo: number, d: number, h = 0, mi = 0, s = 0) => Date.UTC(y, mo - 1, d, h, mi, s) / 1000;

describe("dateAxisTicks: a date axis starts at its From value and steps from it", () => {
  it("steps a sub-day increment from a start that is no round time", () => {
    const lo = at(2026, 3, 1, 9, 3, 20);
    expect(dateAxisTicks(lo, lo + 3 * 7200 + 5, 7200)).toEqual([lo, lo + 7200, lo + 14_400, lo + 21_600]);
  });
  it("keeps a mid-day start at mid-day across whole-day steps", () => {
    const lo = at(2026, 3, 1, 12);
    expect(dateAxisTicks(lo, at(2026, 3, 4, 12), 86_400)).toEqual([lo, at(2026, 3, 2, 12), at(2026, 3, 3, 12), at(2026, 3, 4, 12)]);
  });
  it("steps months by the calendar from the start's day, clamped to the month's last", () => {
    expect(dateAxisTicks(at(2025, 1, 31), at(2025, 8, 1), 30 * 86_400).map((t) => new Date(t * 1000).toISOString().slice(0, 10))).toEqual(["2025-01-31", "2025-02-28", "2025-03-31", "2025-04-30", "2025-05-31", "2025-06-30", "2025-07-31"]);
  });
  it("steps years from the start's date", () => {
    expect(dateAxisTicks(at(2020, 5, 3), at(2023, 6, 1), 365 * 86_400).map((t) => new Date(t * 1000).toISOString().slice(0, 10))).toEqual(["2020-05-03", "2021-05-03", "2022-05-03", "2023-05-03"]);
  });
  it("gives no ticks for a bad range or step", () => {
    expect(dateAxisTicks(NaN, 5, 1)).toEqual([]);
    expect(dateAxisTicks(0, 5, 0)).toEqual([]);
  });
});
