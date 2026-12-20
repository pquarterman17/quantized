// Where the drawn curves are (lib/plotInk), and a results table placed by them (lib/fitLabelPlace `frameTableSpot`, lib/tableAutoFit).

import type uPlot from "uplot";
import { describe, expect, it } from "vitest";

import { coversInk, frameTableSpot } from "./fitLabelPlace";
import { plotInk } from "./plotInk";
import { autoTableAt } from "./tableAutoFit";

const W = 800;
const H = 400;
/** A plot of `ys` over x 0..100; scale y is linear 0..100, y2 linear 0..1, ylog log 1..1000. */
function plot(x: number[], ys: { y: (number | null | undefined)[]; scale?: string; width?: number; show?: boolean }[]): uPlot {
  const pos: Record<string, (v: number) => number> = {
    x: (v) => (v / 100) * W, y: (v) => H * (1 - v / 100), y2: (v) => H * (1 - v), ylog: (v) => H * (1 - Math.log10(v) / 3),
  };
  return { over: { clientWidth: W, clientHeight: H }, data: [x, ...ys.map((s) => s.y)], series: [{}, ...ys.map(({ scale = "y", width = 1, show = true }) => ({ scale, width, show }))], valToPos: (v: number, k: string) => pos[k]!(v) } as unknown as uPlot;
}
const has = (p: ReturnType<typeof plotInk>, x: number, y: number) => p!.x.some((v, i) => Math.abs(v - x) < 0.01 && Math.abs(p!.y[i]! - y) < 0.015);

describe("plotInk", () => {
  it("fills the line between two far-apart points, and not across a blank or for symbols only", () => {
    expect(has(plotInk(plot([0, 100], [{ y: [0, 100] }])), 0.5, 0.5)).toBe(true);
    expect(has(plotInk(plot([0, 50, 100], [{ y: [50, null, 50] }])), 0.25, 0.5)).toBe(false);
    expect(has(plotInk(plot([0, 50, 100], [{ y: [50, undefined, 50] }])), 0.25, 0.5)).toBe(true);
    expect(has(plotInk(plot([0, 100], [{ y: [0, 100], width: 0 }])), 0.5, 0.5)).toBe(false);
  });

  it("reads each curve on its own axis, log or right-hand, and skips a hidden one", () => {
    expect(has(plotInk(plot([0, 100], [{ y: [0.5, 0.5], scale: "y2" }])), 0.5, 0.5)).toBe(true);
    expect(has(plotInk(plot([0, 100], [{ y: [100, 100], scale: "ylog" }])), 0.5, 1 / 3)).toBe(true);
    expect(plotInk(plot([0, 100], [{ y: [50, 50], show: false }]))).toBeNull();
  });

  it("keeps a one-point peak of a long curve, and no more places than the frame has", () => {
    const x = Array.from({ length: 50_001 }, (_, i) => i / 500);
    const ink = plotInk(plot(x, [{ y: x.map((_, i) => (i === 12_347 ? 90 : 5)) }]));
    expect(has(ink, 12_347 / 50_000, 0.1)).toBe(true);
    expect(ink!.x.length).toBeLessThan(1000);
  });

  it("a segment that runs far outside a zoomed frame counts inside it only", () => {
    const ink = plotInk(plot([-1e9, 1e9], [{ y: [50, 50] }]));
    expect(ink!.x.length).toBeLessThanOrEqual(W / 4 + 2);
    expect(has(ink, 0.5, 0.5)).toBe(true);
  });
});

describe("a table placed by the drawn curves", () => {
  const steep = plotInk(plot([0, 50, 55, 90, 100], [{ y: [0, 4, 100, 98, 3] }]))!;

  it("takes a clear corner, off the boxes it is given", () => {
    const spot = frameTableSpot(steep, [0.2, 0.25]);
    expect(spot.clear).toBe(true);
    expect(coversInk(steep, spot.at)).toBe(false);
    const other = frameTableSpot(steep, [0.2, 0.25], [[spot.at[0], spot.at[1], spot.at[0] + 0.2, spot.at[1] + 0.25]]);
    expect(other.at).not.toEqual(spot.at);
  });

  it("leaves its stored place when a curve runs through it, and keeps it when it is clear", () => {
    const rows = [["P", "V"], ["a", "1"]];
    const frame = { width: W, height: H };
    const moved = autoTableAt([0.85, 0.3, 0.13, 0.3], rows, frame, steep); // only the line from (90, 98) to (100, 3) is there, no point
    expect(coversInk(steep, moved)).toBe(false);
    expect(autoTableAt([0.1, 0.1, 0.2, 0.3], rows, frame, steep)).toEqual([0.1, 0.1, 0.2, 0.3]);
  });
});
