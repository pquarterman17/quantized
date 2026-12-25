// Region stats, Integrate and FWHM: the rows they read and the curve they report. References are hand sums of the typed values.
import type uPlot from "uplot";
import { describe, expect, it } from "vitest";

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
