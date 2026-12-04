// The connect line and the curve beside the box (plan item 53, S19, S20): what is accepted when a saved look is read, the wire objects, and
// the geometry pinned by the shared fixture `tests/fixtures/wire/box_connect.json` (made by `calc/figure_box_connect.py`, which
// `tests/test_figure_box_connect.py` checks against the same file).

import { readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";

import { cachedProfile, cleanConnect, cleanCurve, connectWire, curveProfile, curveWire, linePaths, rowPaths, type CurveKind } from "./boxConnect";
import { cleanBoxLook, hasGlyphLook, looksNeedValues } from "./boxLook";
import { deterministicJitter } from "./jitter";
import { pointOffset } from "../components/Stage/statBoxLookPaint";

interface Fixture {
  curves: { values: number[]; kind: CurveKind; x: number[] | null; h: number[] | null }[];
  lines: { breaks: boolean[]; ys: (number | null)[]; paths: [number, number][][] }[];
  rows: {
    breaks: boolean[]; rows: [number, number][][]; paths: [number, number, number][][]; ticks: number[]; xs: number[][];
    at: { half: number[]; where: ("over" | "left" | "right")[]; jitter: number[]; labels: string[] };
  }[];
}
const FIX = JSON.parse(readFileSync(join(dirname(fileURLToPath(import.meta.url)), "..", "..", "..", "tests", "fixtures", "wire", "box_connect.json"), "utf8")) as Fixture;

describe("what is accepted when a saved connect line or curve is read", () => {
  it("needs a valid kind, and a percentile needs its number", () => {
    expect(cleanConnect({ what: "nonsense" })).toBeUndefined();
    expect(cleanConnect({ what: "percentile" })).toBeUndefined();
    expect(cleanConnect({ what: "percentile", p: 120 })).toBeUndefined();
    expect(cleanConnect({ what: "percentile", p: 90, color: "#ABCDEF", width: 99, line: "dashed", extra: 1 })).toEqual({ what: "percentile", p: 90, color: "#abcdef", line: "dashed" });
    expect(cleanConnect({ what: "mean", line: "custom", dash: [4, 2] })).toEqual({ what: "mean", line: "custom", dash: [4, 2] });
    expect(cleanConnect({ what: "mean", line: "custom", dash: ["x"] })).toEqual({ what: "mean" });
    expect(cleanCurve({ kind: "violin" })).toBeUndefined();
    expect(cleanCurve({ kind: "kernel", color: "red", fill: "#102030", fillAlpha: 2, width: 3 })).toEqual({ kind: "kernel", fill: "#102030", width: 3 });
  });
  it("is read inside a box look; a look with only these keys restyles no box", () => {
    const look = cleanBoxLook({ connect: { what: "median" }, curve: { kind: "normal" } });
    expect(look).toEqual({ connect: { what: "median" }, curve: { kind: "normal" } });
    expect(hasGlyphLook(look)).toBe(false);
    expect(hasGlyphLook({ ...look, whiskerWidth: 2 })).toBe(true);
    expect(cleanBoxLook({ connect: { what: "x" } })).toBeUndefined();
  });
  it("asks for the raw values where a curve, a percentile line or a points line needs them", () => {
    expect(looksNeedValues({ "*": { connect: { what: "mean" } } })).toBe(false);
    expect(looksNeedValues({ "*": { connect: { what: "points" } } })).toBe(true);
    expect(looksNeedValues({ "*": { connect: { what: "percentile", p: 5 } } })).toBe(true);
    expect(looksNeedValues({ a: { curve: { kind: "normal" } } })).toBe(true);
  });
});

describe("the wire objects", () => {
  it("resolve every unset part to the default: the plot's ink for the line, the box's colour for the curve", () => {
    expect(connectWire({ what: "mean" }, [true, false])).toEqual({ what: "mean", p: 90, color: null, width: 1.5, dash: null, breaks: [true, false], at: null });
    expect(connectWire({ what: "median", color: "#112233", width: 2, line: "dashed" }, [true]).dash?.length).toBeGreaterThan(0);
    expect(curveWire({ kind: "kernel" }, "#336699", 0.3)).toEqual({ kind: "kernel", color: "#336699", fill: "#336699", fill_alpha: 0.25, width: 1.25, half: 0.3 });
    expect(curveWire({ kind: "normal", fill: "#000000", fillAlpha: 0 }, "#336699", 0.3).fill_alpha).toBe(0);
  });
});

describe("the geometry pinned by tests/fixtures/wire/box_connect.json", () => {
  it("the curve of a sample, normal and kernel", () => {
    for (const c of FIX.curves) {
      const got = curveProfile(c.values, c.kind);
      if (c.x === null) {
        expect(got).toBeNull();
        continue;
      }
      expect(got).not.toBeNull();
      got!.x.forEach((v, i) => expect(v).toBeCloseTo(c.x![i], 9));
      got!.h.forEach((v, i) => expect(v).toBeCloseTo(c.h![i], 9));
    }
  });
  it("the lines through one value per group", () => {
    for (const c of FIX.lines) expect(linePaths(c.breaks, c.ys.map((y) => (y === null ? NaN : y)))).toEqual(c.paths);
  });
  it("the lines of one row over the groups, cut at a break", () => {
    for (const c of FIX.rows) expect(rowPaths(c.breaks, c.rows)).toEqual(c.paths);
  });
  it("each row line ends on the drawn point: the same placement as the points, jitter or column included", () => {
    for (const c of FIX.rows) {
      const xs = rowPaths(c.breaks, c.rows).map((path) =>
        path.map(([i, , row]) => c.ticks[i] + pointOffset(c.at.where[i], deterministicJitter(row!, c.at.labels[i]), c.at.half[i], c.at.jitter[i])));
      xs.forEach((p, k) => p.forEach((x, j) => expect(x).toBeCloseTo(c.xs[k][j], 9)));
    }
    expect(new Set(FIX.rows.flatMap((c) => c.at.where)).size).toBe(3); // over, left and right are all pinned
  });
  it("the curve of a group is computed once per group and kind", () => {
    const g = {};
    let calls = 0;
    const values = (): number[] => (calls++, [1, 2, 4, 8]);
    const first = cachedProfile(g, values, "kernel");
    expect(cachedProfile(g, values, "kernel")).toBe(first);
    cachedProfile(g, values, "normal");
    cachedProfile(g, values, "normal");
    expect(calls).toBe(2);
    cachedProfile({}, values, "kernel");
    expect(calls).toBe(3);
  });
});
