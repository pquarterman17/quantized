import { describe, expect, it } from "vitest";
import fixture from "../../../tests/fixtures/wire/box_rule.json";
import { type BoxQuantile, type BoxWhisker, boxRuleNote, checkBoxRule, cleanBoxRule, percentileBy, ruleCoefficient } from "./boxRule";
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

describe("a saved or imported rule", () => {
  it("keeps only what differs from the default and drops what is malformed", () => {
    expect(cleanBoxRule(undefined)).toBeUndefined();
    expect(cleanBoxRule({})).toBeUndefined();
    expect(cleanBoxRule({ quantile: "linear", whisker: "iqr", k: 1.5 })).toBeUndefined();
    expect(cleanBoxRule({ quantile: "avg" })).toEqual({ quantile: "avg" });
    expect(cleanBoxRule({ whisker: "sd", k: 2 })).toEqual({ whisker: "sd", k: 2 });
    expect(cleanBoxRule({ whisker: "sd", k: 1 })).toEqual({ whisker: "sd" });
    expect(cleanBoxRule({ whisker: "pct", lo: 10, hi: 90 })).toEqual({ whisker: "pct", lo: 10, hi: 90 });
    expect(cleanBoxRule({ whisker: "pct", lo: 90, hi: 10 })).toEqual({ whisker: "pct" });
    expect(cleanBoxRule({ quantile: "zz", whisker: "zz", k: -3 })).toBeUndefined();
    expect(cleanBoxRule({ whisker: "range", k: 3 })).toEqual({ whisker: "range" });
  });
  it("says the rule in words, and nothing for the default", () => {
    expect(boxRuleNote(undefined)).toBeNull();
    expect(boxRuleNote({ whisker: "sd" })).toBe("Whiskers: mean +/- 1 x SD.");
    expect(boxRuleNote({ quantile: "avg", whisker: "range" })).toBe("Quartiles: Origin's rule (averaged ranks). Whiskers: min to max.");
    expect(boxRuleNote({ k: 3 })).toBe("Whiskers: 3 x IQR.");
    expect(ruleCoefficient({ whisker: "range" })).toBeNull();
    expect(ruleCoefficient(undefined)).toBe(1.5);
  });
});

describe("the coefficient a rule draws with is the one it says", () => {
  const A = [1, 2, 3, 4, 5, 6, 7, 20]; // mean 6, sample SD 6
  const SD = Math.sqrt(A.reduce((t, x) => t + (x - 6) ** 2, 0) / (A.length - 1));
  it("a mean +/- SD or SE rule without a coefficient is 1, never 1.5", () => {
    expect(checkBoxRule({ whisker: "sd" }).k).toBe(1);
    expect(checkBoxRule({ whisker: "se" }).k).toBe(1);
    expect(checkBoxRule({ whisker: "iqr" }).k).toBe(1.5);
    expect(checkBoxRule(undefined).k).toBe(1.5);
    const b = boxStatsClient(A, 1.5, "", { whisker: "sd" });
    expect([b.whislo, b.whishi].map((x) => Math.round(x * 1e9) / 1e9)).toEqual([6 - SD, 6 + SD].map((x) => Math.round(x * 1e9) / 1e9));
  });
  it("every picker value and coefficient, cleaned as the controls clean it: the drawn ends are the printed coefficient", () => {
    const kinds: BoxWhisker[] = ["iqr", "sd", "se"];
    for (const whisker of kinds) {
      for (const k of [undefined, 0.5, 1, 1.5, 2, 2.5, 3]) {
        const rule = cleanBoxRule({ whisker, ...(k === undefined ? {} : { k }) });
        const used = ruleCoefficient(rule === undefined ? { whisker: "iqr" } : { whisker, ...rule });
        const say = boxRuleNote(rule === undefined ? undefined : { whisker, ...rule });
        const b = boxStatsClient(A, 1.5, "", rule === undefined ? undefined : { whisker, ...rule });
        const label = `${whisker} k=${k}`;
        if (whisker === "iqr") {
          const same = boxStatsClient(A, used as number);
          expect([b.whislo, b.whishi], label).toEqual([same.whislo, same.whishi]);
        } else {
          const half = (used as number) * (whisker === "sd" ? SD : SD / Math.sqrt(A.length));
          expect(near(b.whislo, 6 - half) && near(b.whishi, 6 + half), label).toBe(true);
          expect(say ?? "", label).toContain(`${used} x ${whisker === "sd" ? "SD" : "SE"}`);
        }
      }
    }
  });
  it("the percentile pairs are named in ordinals", () => {
    expect(boxRuleNote({ whisker: "pct", lo: 1, hi: 99 })).toContain("1st to 99th percentile");
    expect(boxRuleNote({ whisker: "pct", lo: 10, hi: 90 })).toContain("10th to 90th percentile");
    expect(boxRuleNote({ whisker: "pct", lo: 2, hi: 98 })).toContain("2nd to 98th percentile");
  });
});

describe("the box edges (S4)", () => {
  it("are validated, the default pair is dropped, and a half pair is dropped", () => {
    expect(cleanBoxRule({ boxLo: 10, boxHi: 90 })).toEqual({ boxLo: 10, boxHi: 90 });
    expect(cleanBoxRule({ boxLo: 25, boxHi: 75 })).toBeUndefined();
    expect(cleanBoxRule({ boxLo: 10 })).toBeUndefined();
    expect(cleanBoxRule({ boxLo: 60, boxHi: 90 })).toBeUndefined(); // the median must stand inside the box
    expect(cleanBoxRule({ boxLo: -1, boxHi: 90 })).toBeUndefined();
    expect(() => checkBoxRule({ boxLo: 50, boxHi: 80 })).toThrow(/box edge/);
  });
  it("move the box, the IQR and the fences; the median stays", () => {
    const v = [2.1, 2.5, 3.0, 3.2, 3.9, 4.4, 4.5, 5.1, 5.8, 6.0, 6.6, 7.3, 7.4, 8.8, 9.5, 11.0, 15.0, 0.4];
    const a = boxStatsClient(v, 1.5, "", {});
    const b = boxStatsClient(v, 1.5, "", { boxLo: 10, boxHi: 90 });
    expect(b.q1).toBeLessThan(a.q1);
    expect(b.q3).toBeGreaterThan(a.q3);
    expect(b.median).toBe(a.median);
  });
  it("say themselves in the footnote", () => {
    expect(boxRuleNote({ boxLo: 10, boxHi: 90 })).toBe("Box: 10th to 90th percentile.");
    expect(boxRuleNote({ boxLo: 5, boxHi: 95, whisker: "range" })).toBe("Box: 5th to 95th percentile. Whiskers: min to max.");
  });
});
