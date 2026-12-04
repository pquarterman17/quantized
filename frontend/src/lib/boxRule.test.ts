import { describe, expect, it } from "vitest";
import fixture from "../../../tests/fixtures/wire/box_rule.json";
import { type BoxQuantile, percentileBy } from "./boxRule";
import { boxStatsClient } from "./statstage";

// The same numbers `tests/test_calc_box_rule.py` holds `calc.statplots.box_stats` to: Origin's own percentile read-back and every whisker rule.
const NAMES = ["avg", "nearest", "edf", "weibull", "np"] as const;
const near = (a: number, b: number) => Math.abs(a - b) <= 1e-9 * Math.max(1, Math.abs(b));

describe("percentileBy equals Origin's own read-back", () => {
  for (const row of fixture.quantile) {
    it(`n = ${row.values.length}`, () => {
      const s = [...row.values].sort((a, b) => a - b);
      for (const nm of NAMES) row.percents.forEach((p, i) => expect(near(percentileBy(s, p, nm), (row.origin as Record<string, number[]>)[nm][i])).toBe(true));
      row.percents.forEach((p, i) => expect(near(percentileBy(s, p, "linear"), row.linear[i])).toBe(true));
    });
  }
});

describe("boxStatsClient under each rule equals the backend's numbers", () => {
  it("every case of the shared fixture", () => {
    for (const c of fixture.boxes) {
      const b = boxStatsClient(c.values, 1.5, "", Object.keys(c.rule).length ? (c.rule as { quantile?: BoxQuantile }) : undefined);
      const e = c.expect;
      for (const k of ["q1", "median", "q3", "whislo", "whishi", "mean"] as const) expect(near(b[k], e[k]), `${JSON.stringify(c.rule)} ${k}`).toBe(true);
      expect(b.n).toBe(e.n);
      expect(b.fliers.length).toBe(e.fliers.length);
      b.fliers.forEach((f, i) => expect(near(f, e.fliers[i])).toBe(true));
    }
  });
  it("without a rule the numbers are today's: linear quartiles, 1.5 x IQR whiskers", () => {
    const v = [1, 2, 4, 8, 16, 32, 64, 128, 256, 512, 1024, 2048];
    expect(boxStatsClient(v).q3).toBe(320);
    expect(boxStatsClient(v, 1.5, "", { quantile: "avg" }).q3).toBe(384);
    const a = boxStatsClient(v);
    const b = boxStatsClient(v, 1.5, "", {});
    expect([b.q1, b.median, b.q3, b.whislo, b.whishi, b.fliers]).toEqual([a.q1, a.median, a.q3, a.whislo, a.whishi, a.fliers]);
  });
});
