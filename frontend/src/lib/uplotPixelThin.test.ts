import { describe, expect, it } from "vitest";
import type uPlot from "uplot";

import { loopPoints } from "./uplotPointClip";
import { THIN_ABOVE, thinPoints } from "./uplotPixelThin";

/** A stand-in for a uPlot instance: x and y map to device pixels 1:1, the plot area is 200 x 100. */
function fake(xs: number[], ys: number[][], series: Partial<uPlot.Series>[] = []): uPlot {
  return {
    data: [xs, ...ys],
    bbox: { left: 0, top: 0, width: 200, height: 100 },
    series: [{}, ...ys.map((_, i) => ({ show: true, alpha: 1, scale: "y", points: { qzThin: true }, ...series[i] }))],
    valToPos: (v: number) => v,
  } as unknown as uPlot;
}
const run = (p: uPlot.Series.Points, u: uPlot, sidx = 1) => (p.filter as (u: uPlot, i: number, s: boolean) => number[] | null)(u, sidx, true);

describe("thinPoints", () => {
  const big = Array.from({ length: THIN_ABOVE + 10 }, (_, i) => i);

  it("returns the series' own filter result below the threshold (same canvas calls as before)", () => {
    const u = fake([1, 2, 3], [[1, 2, 3]]);
    expect(run(thinPoints({ show: true }), u)).toBeNull();
    const own = thinPoints({ show: true, filter: () => [0, 2] });
    expect(run(own, u)).toEqual([0, 2]);
  });

  it("keeps one marker per device pixel above it, the first of each", () => {
    const xs = big.map((i) => (i % 50) + 0.2 * ((i % 3) - 1)); // three sub-pixel shifts of the same pixel
    const ys = big.map((i) => (i % 7) * 10);
    const out = run(thinPoints({ show: true }), fake(xs, [ys]))!;
    expect(out.length).toBe(350); // 50 x values x 7 y values, each once
    expect(out.slice(0, 3)).toEqual([0, 1, 2]);
    expect(out).toEqual([...out].sort((a, b) => a - b));
  });

  it("composes with the series' own filter and drops missing and far-off rows", () => {
    const xs = big.map((i) => (i === 5 ? NaN : i === 6 ? 100000 : i % 20));
    const ys = big.map(() => 50);
    const p = thinPoints({ show: true, filter: (u) => (u.data[0] as number[]).map((_, i) => i).filter((i) => i % 2 === 0) });
    const out = run(p, fake(xs, [ys]))!;
    expect(out.every((i) => i % 2 === 0 && i !== 6)).toBe(true);
    expect(out.length).toBe(10); // the even rows reach x = 0, 2, ..., 18
  });

  it("never thins a translucent marker or a translucent series", () => {
    const xs = big.map(() => 10);
    const ys = big.map(() => 10);
    const t = thinPoints({ show: true, fill: "color-mix(in oklab, red 50%, transparent)" });
    expect(t.filter).toBeUndefined(); // no filter at all: uPlot draws every row
    expect((t as { qzThin?: boolean }).qzThin).toBeUndefined();
    expect(run(thinPoints({ show: true }), fake(xs, [ys], [{ alpha: 0.5 }]))).toBeNull();
  });

  it("counts only shown series that draw markers", () => {
    const xs = [1, 2, 3, 4];
    const u = fake(xs, [[1, 2, 3, 4], big.map(() => 1)], [{}, { points: {} as never }]);
    expect(run(thinPoints({ show: true }), u)).toBeNull(); // the big series draws no markers
  });

  it("is what loopPoints hands every marker series", () => {
    const p = loopPoints({ show: true, size: 5 }, true);
    expect((p as { qzThin?: boolean }).qzThin).toBe(true);
    expect(loopPoints({ show: false }, true)).toEqual({ show: false });
  });
});
