// An analysis overlay is drawn on the Y axis of the curve it was computed on: Y2 in the canvas payload, Y3+ through
// `of`, and the export's y2_keys / y_axes lists. Pins the fix for "overlays always sit on the primary axis".

import { describe, expect, it } from "vitest";

import type { FigureSpec } from "./api/figures";
import { overlayAxisFields } from "./figureOverlayAxes";
import { withExtraYAxes, type ResolvedExtraY } from "./multiY";
import { overlayAxis } from "./overlayAxis";
import { composeDisplayPayload, withBaselineOverlay, withFitOverlay, withPeakOverlay, type PlotPayload } from "./plotdata";
import { withFitPreview } from "./fitPreviewCurve";

const base = (): PlotPayload => ({
  data: [[0, 1, 2], [100, 50, 25], [0.002, 0.001, 0.0005]],
  series: [{ label: "L", unit: "V", axis: 0 }, { label: "R", unit: "A", axis: 1 }],
  xLabel: "t", xUnit: "s",
});
const band = [{ label: "95% CI low", y: [0.0019, 0.0009, 0.0004] }, { label: "95% CI high", y: [0.0021, 0.0011, 0.0006] }];
const fitOn = (yKey: number) => ({ datasetId: "d", binding: { yKey, xKey: null }, y: [0.002, 0.001, 0.0005], band });
const axes = (p: PlotPayload) => p.series.map((s) => s.axis ?? 0);

describe("overlayAxis", () => {
  it("follows the plotted series' own axis, and names the channel for Y3+", () => {
    const s = base().series;
    expect(overlayAxis(s, [0, 1], { yKey: 1, xKey: null })).toEqual({ axis: 1, of: 1 });
    expect(overlayAxis(s, [0, 1], { yKey: 0, xKey: null })).toEqual({ of: 0 });
  });
  it("follows nothing without a curve: no binding, yKey -1, an unplotted channel, no plotted list", () => {
    const s = base().series;
    expect(overlayAxis(s, [0, 1], null)).toEqual({});
    expect(overlayAxis(s, [0, 1], { yKey: -1, xKey: null })).toEqual({});
    expect(overlayAxis(s, [0, 1], { yKey: 7, xKey: null })).toEqual({});
    expect(overlayAxis(s, undefined, { yKey: 1, xKey: null })).toEqual({});
  });
});

describe("overlays on the canvas payload", () => {
  it("a fit of the right-axis channel, with its band edges, is drawn on Y2", () => {
    const out = withFitOverlay(base(), fitOn(1), "d", [0, 1]);
    expect(axes(out)).toEqual([0, 1, 1, 1, 1]);
    expect(out.series.slice(2).map((s) => s.of)).toEqual([1, 1, 1]);
  });
  it("a fit of the left-axis channel stays on Y1 while a Y2 curve exists", () => {
    expect(axes(withFitOverlay(base(), fitOn(0), "d", [0, 1]))).toEqual([0, 1, 0, 0, 0]);
  });
  it("without the plotted list (an older caller) nothing changes", () => {
    expect(axes(withFitOverlay(base(), fitOn(1), "d"))).toEqual([0, 1, 0, 0, 0]);
  });
  it("a baseline and peak markers follow their curve", () => {
    const o = { datasetId: "d", binding: { yKey: 1, xKey: null }, y: [1, 2, 3] };
    expect(axes(withBaselineOverlay(base(), o, "d", [0, 1]))).toEqual([0, 1, 1]);
    expect(axes(withPeakOverlay(base(), o, "d", [0, 1]))).toEqual([0, 1, 1]);
  });
  it("the composed payload threads the plotted list through", () => {
    const out = composeDisplayPayload(base(), {
      id: "d", waterfall: 0, dropped: new Set(), excludedDisplay: "hide", fitOverlay: fitOn(1), baselineOverlay: null,
      peakOverlay: null, derivOverlay: null, selection: null, plotted: [0, 1],
    });
    expect(axes(out)).toEqual([0, 1, 1, 1, 1]);
  });
  it("a Y3+ assignment moves the overlay with its channel (and back when the channel moves)", () => {
    const three = (ch: number[]): ResolvedExtraY[] => [{ n: 3, keys: ch, lim: null, scale: "linear", fmt: { mode: "auto", digits: 3 }, step: null, label: null, color: null }];
    const fit = withFitOverlay(base(), fitOn(1), "d", [0, 1]);
    expect(axes(withExtraYAxes(fit, [0, 1], three([1])))).toEqual([0, 2, 2, 2, 2]);
    expect(axes(withExtraYAxes(withFitOverlay(base(), fitOn(0), "d", [0, 1]), [0, 1], three([1])))).toEqual([0, 2, 0, 0, 0]);
    expect(axes(withExtraYAxes(fit, [0, 1], []))).toEqual([0, 1, 1, 1, 1]); // channel back on Y2: the overlay stays with it
  });
  it("the initial-guess preview rides its channel's axis", () => {
    const out = withFitPreview(base(), { datasetId: "d", xKey: null, yKey: 1, expr: "p0*x", params: [1] }, { datasetId: "d", xKey: null, channels: [0, 1] });
    expect(axes(out!)).toEqual([0, 1, 1]);
  });
});

describe("overlays on the export request", () => {
  const spec = (over: Partial<FigureSpec>): Pick<FigureSpec, "y2_keys" | "y_axes"> => over;
  it("adds each overlay column to y2_keys when its curve is there", () => {
    expect(overlayAxisFields(spec({ y2_keys: [1] }), [2, 3, 4], [1, 1, 1])).toEqual({ y2_keys: [1, 2, 3, 4] });
  });
  it("leaves a left-axis curve's overlays, and a request with no Y2, alone", () => {
    expect(overlayAxisFields(spec({ y2_keys: [1] }), [2, 3], [0, 0])).toEqual({});
    expect(overlayAxisFields(spec({}), [2], [1])).toEqual({});
    expect(overlayAxisFields(spec({ y2_keys: [1] }), [2], [undefined])).toEqual({});
  });
  it("adds them to the extra axis that holds their curve", () => {
    const y_axes = [{ keys: [1], scale: "linear" as const }, { keys: [0], scale: "log" as const }];
    const out = overlayAxisFields(spec({ y_axes }), [2, 3], [0, 1]);
    expect(out.y_axes).toEqual([{ keys: [1, 3], scale: "linear" }, { keys: [0, 2], scale: "log" }]);
    expect(y_axes[0]!.keys).toEqual([1]); // the request's own lists are not edited
  });
});

describe("withAnalysisOverlays on a Y2 view", () => {
  const data = { time: [0, 1, 2, 3], values: [[100, 0.002], [50, 0.001], [25, 0.0005], [12, 0.0003]], labels: ["L", "R"], units: ["V", "A"], metadata: {} };
  const ds = { id: "d", name: "n", data };
  const view = {
    xKey: null, yKeys: null, seriesOrder: null, hiddenChannels: [], seriesStyles: {}, waterfall: 0, waterfallDx: 0, xScale: "linear" as const,
    yScale: "linear" as const, y2Scale: null, y2Keys: [1], groupKey: null, facetKey: null, stackMode: false, polarMode: false, statMode: false, plotTemplate: "screen" as const,
  };
  const request = (): FigureSpec => ({ dataset: data, y_keys: [0, 1], y2_keys: [1], series_styles: [null, null], fmt: "svg" });
  const fit = (yKey: number) => ({ datasetId: "d", binding: { yKey, xKey: null }, y: [0.002, 0.001, 0.0005, 0.0003], band });
  const sources = (yKey: number) => ({ fitOverlay: { ...fit(yKey), band: [{ label: "lo", y: [1, 1, 1, 1] }, { label: "hi", y: [2, 2, 2, 2] }] }, baselineOverlay: null, peakOverlay: null });

  it("sends the fit of the Y2 channel (and its band) on y2_keys", async () => {
    const { withAnalysisOverlays } = await import("./figureSpecOverlays");
    const out = withAnalysisOverlays(request(), ds, view, sources(1));
    expect(out.y_keys).toEqual([0, 1, 2, 3, 4]);
    expect(out.y2_keys).toEqual([1, 2, 3, 4]);
  });
  it("keeps the fit of the left channel on the left", async () => {
    const { withAnalysisOverlays } = await import("./figureSpecOverlays");
    const out = withAnalysisOverlays(request(), ds, view, sources(0));
    expect(out.y_keys).toEqual([0, 1, 2, 3, 4]);
    expect(out.y2_keys).toEqual([1]);
  });
});
