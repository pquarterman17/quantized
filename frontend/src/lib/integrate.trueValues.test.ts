// The Integrate and region-statistics tools report the data's own values on a waterfall or an offset curve, and the frequency
// count / histogram edges keep a value that sits exactly on the range end. References are hand sums and numpy rules.
import type uPlot from "uplot";
import { describe, expect, it } from "vitest";

import { frequencyTable } from "./frequencyCount";
import { histCounts, histEdges } from "./histSeries";
import { trapz, trueColumn } from "./integrate";
import { statsPlugin } from "./uplotPointerTools";
import { fwhmPlugin, integratePlugin } from "./uplotRegionTools";
import type { RegionStats } from "./regionStats";

const X = [0, 1, 2, 3];
const Y = [1, 3, 2, 4]; // trapezoid over 0..3 = 2 + 2.5 + 3 = 7.5; mean 2.5

/** Drag a band over the whole plot on a stub uPlot (x pixel = x value) and return the statistics. */
function regionStats(data: (number | null)[][], series: Parameters<typeof statsPlugin>[2], yShift?: number[]): RegionStats | null {
  let got: RegionStats | null = null;
  const over = document.createElement("div");
  const u = {
    over,
    data,
    series: data.map((_, i) => ({ label: `s${i}` })),
    posToVal: (px: number) => px,
    valToPos: (v: number) => v * 100,
    redraw: () => {},
  } as unknown as uPlot;
  const ready = statsPlugin((s) => (got = s), "#000", series, yShift).hooks.ready as (u: uPlot) => void;
  ready(u);
  over.dispatchEvent(new MouseEvent("mousedown", { button: 0, clientX: 0 }));
  document.dispatchEvent(new MouseEvent("mousemove", { clientX: 3 }));
  document.dispatchEvent(new MouseEvent("mouseup", { clientX: 3 }));
  return got;
}

describe("analysis tools read true values", () => {
  it("region statistics take the waterfall lift off, ghosts included", () => {
    const lifted = Y.map((v) => v + 10);
    const got = regionStats([X, Y, lifted, [null, 3, null, null], [null, 13, null, null]], [{}, {}, { muted: true }, { muted: true }], [0, 0, 10]);
    expect(got?.series.map((s) => s.mean)).toEqual([2.5, 2.5, 3, 3]);
  });

  it("trueColumn undoes a lift or an offset/factor and keeps missing cells", () => {
    expect(trapz(X, trueColumn([X, Y.map((v) => v + 10)], 1, undefined, [0, 10]), 0, 3)).toBe(7.5);
    expect(trapz(X, trueColumn([X, Y.map((v) => 2 * v + 5)], 1, [2, 5]), 0, 3)).toBe(7.5);
    expect(trueColumn([X, [null, undefined as unknown as null, 12, 13]], 1, undefined, [0, 10])).toEqual([null, undefined, 2, 3]);
  });
});

describe("bin edges that divide the range", () => {
  const spec = { begin: 0, end: 0.9, width: 0.3, closed: "left", lastBin: "full", norm: "count" } as const;

  it("the last edge is the end itself, so the maximum is binned", () => {
    expect((histEdges(spec) as number[]).at(-1)).toBe(0.9);
    expect(histCounts([0, 0.9], spec)).toMatchObject({ heights: [1, 0, 1] });
  });

  it("the frequency count keeps the maximum", () => {
    const t = frequencyTable([0, 0.9], { width: 0.3 });
    expect([t.counts, t.outside]).toEqual([[1, 0, 1], 0]);
  });
});

describe("integrate tool", () => {
  /** Drag the whole band over column 1 of a stub plot and return the reported area. */
  function area(x: number[], y: number[], drawn: NonNullable<Parameters<typeof integratePlugin>[3]>["drawn"], to: number): number {
    let got = NaN;
    const over = document.createElement("div");
    const u = { over, data: [x, y], series: [{}, {}], posToVal: (px: number) => px, valToPos: (v: number) => v * 100, redraw: () => {} } as unknown as uPlot;
    const ready = integratePlugin(null, "#000", "#000", { interactive: true, onIntegrate: (r) => (got = r.area), drawn }).hooks.ready as (u: uPlot) => void;
    ready(u);
    over.dispatchEvent(new MouseEvent("mousedown", { button: 0, clientX: 0 }));
    document.dispatchEvent(new MouseEvent("mouseup", { clientX: to }));
    return got;
  }

  it("reports the area of the data, not of the offset curve", () => {
    expect(area(X, Y.map((v) => v + 10), { series: [{ label: "a", unit: "" }], yShift: [0, 10] }, 3)).toBe(7.5);
    // drawn at x * 2 + 1 and y * 2 + 5 (a per-curve offset and factor)
    const drawn = { series: [{ label: "a", unit: "", aff: [2, 5] as [number, number] }], blockRows: 4, xAff: [[2, 1] as [number, number]] };
    expect(area(X.map((v) => 2 * v + 1), Y.map((v) => 2 * v + 5), drawn, 7)).toBe(7.5);
  });
});

describe("selected rows and the FWHM tool on shifted curves", () => {
  it("a selected-row mark takes its own curve's waterfall lift off", () => {
    const lifted = Y.map((v) => v + 10);
    const got = regionStats([X, Y, lifted, Y, lifted], [{}, {}, { selected: true }, { selected: true }] as never, [0, 0, 10]);
    expect(got?.series.map((s) => s.mean)).toEqual([2.5, 2.5, 2.5, 2.5]);
  });

  it("FWHM reads the data, not the offset curve", () => {
    // triangle, height 10 at x = 5, half maximum at 2.5 and 7.5; drawn at 2y + 1
    const x = Array.from({ length: 11 }, (_, i) => i);
    const y = x.map((v) => 10 - 2 * Math.abs(v - 5));
    let got: { height: number; center: number; fwhm: number } | null = null;
    const over = document.createElement("div");
    const u = { over, data: [x, y.map((v) => 2 * v + 1)], series: [{}, {}], posToVal: (px: number) => px, valToPos: (v: number) => v * 100, redraw: () => {} } as unknown as uPlot;
    const drawn = { series: [{ aff: [2, 1] }] } as never;
    (fwhmPlugin(null, "#000", "#000", { interactive: true, onFwhm: (r) => (got = r), drawn }).hooks.ready as (u: uPlot) => void)(u);
    over.dispatchEvent(new MouseEvent("mousedown", { button: 0, clientX: 0 }));
    document.dispatchEvent(new MouseEvent("mouseup", { clientX: 10 }));
    expect(got).toMatchObject({ height: 10, center: 5, fwhm: 5 });
  });
});

describe("the FWHM marker and waterfalls with an X step", () => {
  // two blocks of 3 rows; block 1 is slid by 5 along X and lifted by 100
  const x = [0, 1, 2, 5, 6, 7];
  const data = [x, [null, null, null, 100, 104, 100]];
  const drawn = { series: [{}], yShift: [0, 100], blockRows: 3, xStep: 5 } as never;

  it("reads the unshifted X and redraws on the measured curve", () => {
    let got: import("./peakwidth").FwhmResult | null = null;
    const over = document.createElement("div");
    const u = { over, data, series: [{}, { label: "B" }], posToVal: (px: number) => px, valToPos: (v: number) => v, redraw: () => {} } as unknown as uPlot;
    (fwhmPlugin(null, "#000", "#000", { interactive: true, onFwhm: (r) => (got = r), drawn }).hooks.ready as (u: uPlot) => void)(u);
    over.dispatchEvent(new MouseEvent("mousedown", { button: 0, clientX: 5 }));
    document.dispatchEvent(new MouseEvent("mouseup", { clientX: 12 }));
    expect(got).toMatchObject({ center: 1, height: 4, curve: "B" });

    const dots: number[][] = [];
    const ctx = new Proxy({}, { get: (_t, k) => (k === "arc" ? (px: number, py: number) => dots.push([px, py]) : () => {}), set: () => true });
    const plot = { ...u, ctx, bbox: { left: 0, top: 0, width: 500, height: 500 }, series: [{}, { label: "B", show: false }] } as unknown as uPlot;
    (fwhmPlugin(got, "#000", "#000", { drawn }).hooks.draw as (u: uPlot) => void)(plot);
    expect(dots).toEqual([[6, 104]]); // the apex, where the curve is drawn

    // B is taken off the plotted channels: no marker, and no throw inside uPlot's draw.
    const without = { ...plot, series: [{}, { label: "A" }] } as unknown as uPlot;
    (fwhmPlugin(got, "#000", "#000", { drawn }).hooks.draw as (u: uPlot) => void)(without);
    expect(dots).toHaveLength(1);
  });
});
