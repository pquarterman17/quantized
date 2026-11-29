// The gallery thumbnails: positions are checked against hand computation, and quantiles against numpy's defaults.
import { describe, expect, it } from "vitest";

import * as data from "./sampleData";
import { lin, quantile, sampleThumbnail, THUMB_H, THUMB_W } from "./sampleThumbnail";

describe("sample thumbnails", () => {
  it("quantile is numpy's linear percentile", () => {
    // np.percentile([1,2,3,4,5], [25, 50, 75]) = 2, 3, 4; np.percentile([1,2,3,4], 25) = 1.75
    expect([0.25, 0.5, 0.75].map((q) => quantile([1, 2, 3, 4, 5], q))).toEqual([2, 3, 4]);
    expect(quantile([1, 2, 3, 4], 0.25)).toBeCloseTo(1.75, 12);
    expect(quantile([7], 0.5)).toBe(7);
  });

  it("lin maps the ends and never returns NaN for a flat range", () => {
    expect(lin(2, 2, 6, 10, 20)).toBe(10);
    expect(lin(6, 2, 6, 10, 20)).toBe(20);
    expect(lin(3, 5, 5, 0, 8)).toBe(4);
  });

  it("decay: first point is top-left, the last is lower and at the right edge (y is down)", () => {
    const d = data.decayWithErrors();
    const dots = sampleThumbnail("errorbars", d).filter((i) => i.t === "dot");
    expect(dots).toHaveLength(d.time.length);
    const first = dots[0]!;
    const last = dots[dots.length - 1]!;
    if (first.t !== "dot" || last.t !== "dot") throw new Error("dots");
    expect(first.x).toBeCloseTo(5, 9);
    expect(last.x).toBeCloseTo(THUMB_W - 5, 9);
    expect(last.y).toBeGreaterThan(first.y);
  });

  it("groups: three boxes in level order, medians matching numpy's median of each group", () => {
    const d = data.groupsCompared();
    const boxes = sampleThumbnail("statistics", d).flatMap((i) => (i.t === "box" ? [i] : []));
    expect(boxes).toHaveLength(3);
    const resp = d.values.map((r) => r[1]!);
    const [lo, hi] = [Math.min(...resp), Math.max(...resp)];
    const y = (v: number) => 55 - ((v - lo) / (hi - lo)) * 50;
    [0, 1, 2].forEach((g) => {
      const v = d.values.filter((r) => r[0] === g).map((r) => r[1]!).sort((a, b) => a - b);
      const med = (v[14]! + v[15]!) / 2; // n = 30: the median is the mean of the 15th and 16th
      expect(boxes[g]!.med).toBeCloseTo(y(med), 9);
      expect(boxes[g]!.q3).toBeLessThan(boxes[g]!.q1); // y down
    });
  });

  it("heat map: one cell per grid point, the peak is the darkest", () => {
    const d = data.intensityMap();
    const cells = sampleThumbnail("map", d).flatMap((i) => (i.t === "cell" ? [i] : []));
    expect(cells).toHaveLength(625);
    const peak = d.values.reduce((m, r, k) => (r[2]! > d.values[m]![2]! ? k : m), 0);
    expect(cells[peak]!.v).toBe(1);
    expect(Math.min(...cells.map((c) => c.v))).toBe(0);
    for (const c of cells) expect(c.x + c.w).toBeLessThanOrEqual(THUMB_W);
  });

  it("every family stays inside the box and has no NaN", () => {
    const fams = [["errorbars", data.decayWithErrors()], ["fit", data.fitWithResiduals()], ["statistics", data.groupsCompared()], ["map", data.intensityMap()], ["surface", data.rippleSurface()], ["ternary", data.ternaryComposition()]] as const;
    for (const [fam, d] of fams) {
      const nums = JSON.stringify(sampleThumbnail(fam, d));
      expect(nums).not.toMatch(/null|NaN/);
      for (const m of nums.matchAll(/"[xy]":(-?[\d.]+)/g)) {
        const v = Number(m[1]);
        expect(v).toBeGreaterThanOrEqual(-0.001);
        expect(v).toBeLessThanOrEqual(THUMB_W + 0.001);
      }
    }
    expect(THUMB_H).toBe(60);
  });
});
