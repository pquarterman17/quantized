import { describe, expect, it } from "vitest";
import type uPlot from "uplot";

import { barPoints, cornerCounts, pickCorner } from "./legendAutoPlace";
import { barBoxes, barPaths } from "./uplotBars";

/** A 400x300 frame at canvas offset (10, 10): data 0..100 maps straight onto it, y up. */
function plot(ys: number[], xs: number[], show = true): uPlot {
  return {
    bbox: { left: 10, top: 10, width: 400, height: 300 },
    data: [xs, ys],
    series: [{}, { show, scale: "y" }],
    scales: { x: { ori: 0 } },
    valToPos: (v: number, key: string) => 10 + (key === "x" ? (v / 100) * 400 : 300 - (v / 100) * 300),
    over: { getBoundingClientRect: () => ({ width: 400, height: 300 }) },
  } as unknown as uPlot;
}

describe("the auto legend counts a bar as occupied", () => {
  const xs = [10, 30, 50, 70, 90];
  const ys = [90, 90, 90, 90, 90]; // tall bars: the top corners hold bars, not only their tops' points

  it("records what the bar path drew", () => {
    const u = plot(ys, xs);
    barPaths([])(u, 1, 0, 4);
    expect(barBoxes.get(u)?.get(1)).toHaveLength(5);
  });

  it("makes a bottom corner under tall bars as occupied as the top corner at their tops", () => {
    const u = plot(ys, xs);
    barPaths([])(u, 1, 0, 4);
    const counts = cornerCounts(barPoints(u), 400, 300, 120, 80);
    expect(counts.se).toBeGreaterThan(0);
    expect(counts.sw).toBeGreaterThan(0);
    expect(counts.ne).toBeGreaterThan(0);
  });

  it("prefers the empty corner over the bars' column of tall and short bars", () => {
    const u = plot([90, 10, 10, 10, 10], xs);
    barPaths([])(u, 1, 0, 4);
    const counts = cornerCounts(barPoints(u), 400, 300, 120, 80);
    expect(counts.nw).toBeGreaterThan(counts.ne);
    expect(["ne", "se"]).toContain(pickCorner(counts));
    expect(counts.ne).toBe(0);
  });

  it("counts nothing for a hidden series or a plot with no bars", () => {
    const u = plot(ys, xs);
    barPaths([])(u, 1, 0, 4);
    (u.series[1] as { show: boolean }).show = false;
    expect(barPoints(u)).toEqual([]);
    expect(barPoints(plot(ys, xs))).toEqual([]);
  });
});
