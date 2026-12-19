import { describe, expect, it } from "vitest";

import { buildDense } from "./fitDense";
import { withFitOverlay, type PlotPayload } from "./plotdata";
import { buildSeriesDefs } from "./uplotSeries";
import { denseSeries } from "./uplotDenseFit";
import type { FitOverlay } from "./types";

const model = (x: number): number => 3 * Math.exp(-x / 2.5) + 0.4;
const xs = Array.from({ length: 40 }, (_v, i) => 0.2 + i * 0.25);
const base = (): PlotPayload => ({
  data: [xs, xs.map((x) => model(x) + 0.01)] as unknown as PlotPayload["data"],
  series: [{ label: "y", unit: "" }],
  xLabel: "x", xUnit: "",
});

async function overlay(withBand = false): Promise<FitOverlay> {
  const y = xs.map(model);
  const band = withBand ? [{ label: "lo", y: y.map((v) => v - 0.1), legend: "band" }, { label: "hi", y: y.map((v) => v + 0.1), legend: "" }] : undefined;
  const dense = await buildDense(xs, y, band, async (g) => ({ y: g.map(model), edges: band ? [g.map((x) => model(x) - 0.1), g.map((x) => model(x) + 0.1)] : undefined }));
  return { datasetId: "d", binding: { yKey: 0, xKey: null }, y, curveFit: true, ...(band ? { band } : {}), dense: dense! };
}

describe("denseSeries", () => {
  it("is valid for the payload the overlay was built on, band edges included", async () => {
    const p = withFitOverlay(base(), await overlay(true), "d");
    const got = denseSeries(p);
    expect([...got.keys()]).toEqual([1, 2, 3]);
    expect(got.get(1)!.runs).toHaveLength(1);
  });
  it("follows a decade offset applied to the plot's copy of the columns", async () => {
    const p = withFitOverlay(base(), await overlay(), "d");
    const scaled = { ...p, data: p.data.map((c, i) => (i === 2 ? (c as number[]).map((v) => v * 100) : c)) as unknown as PlotPayload["data"] };
    const d = denseSeries(scaled).get(1)!;
    expect(d.y[7]).toBeCloseTo(model(d.x[7]!) * 100, 6);
  });
  it("draws the rows when the plot changed the curve some other way, or is thinned", async () => {
    const p = withFitOverlay(base(), await overlay(), "d");
    const bent = { ...p, data: p.data.map((c, i) => (i === 2 ? (c as number[]).map((v) => v * v) : c)) as unknown as PlotPayload["data"] };
    expect(denseSeries(bent).size).toBe(0);
    expect(denseSeries({ ...p, decimated: true } as PlotPayload).size).toBe(0);
  });
  it("is not valid for a band without grid edges", async () => {
    const o = await overlay(true);
    const { edges: _e, ...grid } = o.dense!;
    expect(denseSeries(withFitOverlay(base(), { ...o, dense: grid }, "d")).size).toBe(0);
  });
});

describe("buildSeriesDefs", () => {
  const colors = { accentColor: "#08f", inkColor: "#000", inkDimColor: "#888", isDarkBg: false };
  it("leaves the fit's rows in the data but gives its series no path once the grid is valid", async () => {
    const { regionDecorSettled } = await import("./regionDecorLoader");
    await regionDecorSettled;
    const p = withFitOverlay(base(), await overlay(true), "d");
    const defs = buildSeriesDefs(p, { seriesStyles: [] } as never, ["y", "fit", "lo", "hi"], true, colors as never);
    const fit = defs.series[2] as unknown as { paths?: () => unknown; qzDense?: { fill?: unknown } };
    expect(fit.paths?.()).toBeNull();
    expect(fit.qzDense).toBeDefined();
    const lower = defs.series[3] as unknown as { qzDense?: { fill?: { to: number } } };
    expect(lower.qzDense?.fill?.to).toBe(4); // shaded up to the upper edge by the plugin, not by a uPlot band
    expect(defs.bands).toEqual([]);
  });
});
