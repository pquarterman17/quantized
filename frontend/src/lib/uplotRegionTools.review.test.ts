// Region stats, Integrate and FWHM: the rows they read, the curve the FWHM marker sits on, the cost of the
// shading, and decade offsets. References are hand sums of the typed values.
import type uPlot from "uplot";
import { describe, expect, it } from "vitest";

import { applyLogOffsets } from "./logOffset";
import type { PlotPayload } from "./plotdata";
import type { FwhmResult } from "./peakwidth";
import type { RegionStats } from "./regionStats";
import { statsPlugin } from "./uplotPointerTools";
import { fwhmPlugin, integratePlugin } from "./uplotRegionTools";

type Ready = (u: uPlot) => void;

/** A stub plot: x pixel = x value, y pixel = y value. */
function stub(data: (number | null)[][], labels: string[] = [], extra: object = {}) {
  const over = document.createElement("div");
  return {
    over,
    data,
    series: data.map((_, i) => ({ label: i ? (labels[i - 1] ?? `s${i}`) : "x" })),
    scales: { x: { min: data[0][0], max: data[0][data[0].length - 1] } },
    bbox: { left: 0, top: 0, width: 500, height: 500 },
    posToVal: (px: number) => px,
    valToPos: (v: number) => v,
    redraw: () => {},
    ...extra,
  } as unknown as uPlot;
}

function drag(u: uPlot, plugin: uPlot.Plugin, to: number): void {
  (plugin.hooks.ready as Ready)(u);
  u.over.dispatchEvent(new MouseEvent("mousedown", { button: 0, clientX: 0 }));
  document.dispatchEvent(new MouseEvent("mousemove", { clientX: to }));
  document.dispatchEvent(new MouseEvent("mouseup", { clientX: to }));
}

/** Where the FWHM draw hook puts its marker dot. */
function dots(u: uPlot, result: FwhmResult, opts: Parameters<typeof fwhmPlugin>[3]): number[][] {
  const at: number[][] = [];
  const ctx = new Proxy({}, { get: (_t, k) => (k === "arc" ? (px: number, py: number) => at.push([px, py]) : () => {}), set: () => true });
  (fwhmPlugin(result, "#000", "#000", opts).hooks.draw as Ready)({ ...u, ctx } as unknown as uPlot);
  return at;
}

const X = [0, 1, 2, 3, 4];
const Y = [0, 2, 8, 2, 0]; // mean 2.4, area 12

function measure(u: uPlot, drawn: NonNullable<Parameters<typeof fwhmPlugin>[3]>["drawn"], series: Parameters<typeof statsPlugin>[2], plotted?: number[]) {
  let stats: RegionStats | null = null;
  let area = NaN;
  let peak: FwhmResult | null = null;
  drag(u, statsPlugin((s) => (stats = s), "#000", series, undefined, drawn?.data), 4);
  drag(u, integratePlugin(null, "#000", "#000", { interactive: true, onIntegrate: (r) => (area = r.area), drawn }), 4);
  drag(u, fwhmPlugin(null, "#000", "#000", { interactive: true, onFwhm: (r) => (peak = r), drawn, plotted }), 100);
  return { stats: stats as RegionStats | null, area, peak: peak as FwhmResult | null };
}

describe("a log axis", () => {
  it("measures the payload's rows, not the plot's copy with values <= 0 blanked", () => {
    const masked = stub([X, Y.map((v) => (v > 0 ? v : null))]);
    const drawn = { series: [{ label: "a", unit: "" }], data: [X, Y] as PlotPayload["data"] };
    const got = measure(masked, drawn, drawn.series);
    expect(got.stats?.series[0].mean).toBeCloseTo(2.4, 12);
    expect(got.area).toBe(12);
    expect(got.peak).toMatchObject({ height: 8, center: 2, fwhm: 4 / 3 });
  });
});

describe("the FWHM marker", () => {
  const drawn = { series: [{ label: "a", unit: "" }, { label: "b", unit: "" }] };
  const two = [X, Y.map((v) => v / 2), Y];
  const hiddenFirst = (labels: string[]) => {
    const u = stub(two, labels);
    u.series[1].show = false;
    return u;
  };

  it("stays on the measured curve after a rename and among equal names", () => {
    const { peak } = measure(hiddenFirst(["same", "same"]), drawn, drawn.series, [3, 7]);
    expect(peak).not.toBeNull();
    expect(dots(stub(two, ["same", "same"]), peak!, { drawn, plotted: [3, 7] })).toEqual([[2, 8]]);
    expect(dots(stub(two, ["other", "renamed"]), peak!, { drawn, plotted: [3, 7] })).toEqual([[2, 8]]);
    // the channel moved to the first column; then it left the plot
    expect(dots(stub([X, Y], ["renamed"]), peak!, { drawn, plotted: [7] })).toEqual([[2, 8]]);
    expect(dots(stub([X, Y], ["same"]), peak!, { drawn, plotted: [3] })).toEqual([]);
  });
});

describe("Integrate shading on a long record", () => {
  it("draws a thinned path, keeps the series paths while dragging, and integrates every row", () => {
    const n = 200_000;
    const x = Array.from({ length: n }, (_, i) => i);
    const redraws: unknown[] = [];
    const u = stub([x, x.map((i) => i % 2)], [], { redraw: (paths?: boolean) => redraws.push(paths) });
    let area = NaN;
    const plugin = integratePlugin(null, "#000", "#000", { interactive: true, onIntegrate: (r) => (area = r.area) });
    drag(u, plugin, n - 1);
    expect(area).toBe((n - 1) / 2);
    expect(redraws).toContain(false);
    let points = 0;
    const ctx = new Proxy({}, { get: (_t, k) => (k === "lineTo" ? () => points++ : () => {}), set: () => true });
    const committed = integratePlugin({ xlo: 0, xhi: n - 1, area }, "#000", "#000");
    (committed.hooks.draw as Ready)({ ...u, ctx } as unknown as uPlot);
    expect(points).toBeGreaterThan(100);
    expect(points).toBeLessThan(10_000);
  });
});

describe("a decade offset", () => {
  const payload = { data: [X, Y] as PlotPayload["data"], series: [{ label: "M", unit: "emu" }], xLabel: "x", xUnit: "" };
  const shifted = applyLogOffsets(payload, [0], { 0: { logOffset: 2 } }, true);

  it("is taken off every tool's numbers, and the marker sits on the drawn curve", () => {
    const u = stub(shifted.data as unknown as number[][], [shifted.series[0].label]);
    const got = measure(u, shifted, shifted.series, [0]);
    expect(got.stats?.series[0]).toMatchObject({ label: "M", mean: 2.4 });
    expect(got.area).toBeCloseTo(12, 12);
    expect(got.peak).toMatchObject({ height: 8, center: 2 });
    expect(dots(u, got.peak!, { drawn: shifted, plotted: [0] })).toEqual([[2, 800]]);
  });
});
