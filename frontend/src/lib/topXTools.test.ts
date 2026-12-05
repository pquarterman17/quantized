// What the analysis tools do with a curve flagged `topX` (lib/topXCurves.ts). The data never change, so every tool that reads numbers reads
// the curve's TRUE X (the top-axis value); what is DRAWN back over the plot (a fit line, baseline, peaks, a marker) is not laid on a curve
// that sits elsewhere: it is not drawn, and the tool says so.
import type uPlot from "uplot";
import { describe, expect, it, vi } from "vitest";

import { curveXOn } from "./curveOffsets";
import { hasCurveOffset } from "./curveOffsetSet";
import type { CurveOpts } from "./curveStage";
import { previewShifted } from "./fitPreviewCurve";
import { markerWhy } from "./gadgetMarkerPlace";
import { buildColumns, composeDisplayPayload } from "./plotdata";
import { topXPlan } from "./topXCurves";
import { defaultPlotView } from "./plotview";
import type { Dataset } from "./types";
import { readoutPlugin } from "./uplotPointerTools";
import { expandWaterfallX } from "./waterfallX";

const DS: Dataset = { id: "d1", name: "t", data: { time: [10, 20, 30], values: [[1, 10], [2, 20], [3, 30]], labels: ["A", "B"], units: ["", ""], metadata: {} } };
const view = { ...defaultPlotView(), xFmt: { mode: "auto" as const, digits: 2, top: { kind: "linear" as const, factor: 2, shift: 10, own: true } } };
const aff = topXPlan(view).aff!;
const styles = { 1: { topX: true as const } };
const NO = { fitOverlay: null, baselineOverlay: null, peakOverlay: null, derivOverlay: null };
const none = () => ({ errorBars: new Map(), errorSpans: new Map(), colorByColumns: new Map() });
const fit = { datasetId: "d1", binding: { yKey: 1, xKey: null } as never, y: [11, 21, 31] };
const stage = () => {
  const p = composeDisplayPayload(buildColumns(DS.data, null, null, [0, 1]), { id: "d1", waterfall: 0, dropped: new Set(), excludedDisplay: "hide", fitOverlay: fit, baselineOverlay: null, peakOverlay: null, derivOverlay: null, selection: null });
  const cur: CurveOpts = { seriesStyles: styles, plotted: [0, 1], xScale: "linear", yScale: "linear", y2Keys: null, overlays: { ...NO, fitOverlay: fit }, topAff: aff };
  return { before: JSON.stringify(p.data), out: expandWaterfallX(p, 2, 0, none(), undefined, cur).displayPayload, input: p };
};

describe("tools on a flagged curve", () => {
  it("cursor read-out: the TRUE x (the top-axis value) and y, and it says the value belongs to the top axis", () => {
    const { out } = stage();
    const onReadout = vi.fn();
    const rows = (out.data[0] as unknown as number[]).length;
    const idx = rows / 2 + 1; // B's block, its second row
    const u = { data: out.data, cursor: { idx, left: 5 }, series: [{}, ...out.series.map((s) => ({ label: s.label, show: true }))], posToVal: () => 0 } as unknown as uPlot;
    (readoutPlugin(onReadout, undefined, out.blockRows, undefined, undefined, out).hooks.setCursor as (u: uPlot) => void)(u);
    const r = onReadout.mock.calls[0][0] as { x: number; onTop?: boolean; rows: { label: string; y: number }[] };
    expect(r.x).toBeCloseTo(20, 9); // not the drawn 5
    expect(r.onTop).toBe(true);
    expect(r.rows.find((x) => x.label.startsWith("B"))?.y).toBe(20);
  });

  it("fit / baseline / peaks lines are NOT drawn over a curve that sits elsewhere (screen), and the input data are untouched", () => {
    const { out, before, input } = stage();
    const cols = out.data as unknown as (number | null)[][];
    const fitIdx = out.series.findIndex((s) => s.label === "fit");
    expect(fitIdx).toBeGreaterThan(-1);
    expect(cols[fitIdx + 1].every((v) => v === null)).toBe(true);
    expect(JSON.stringify(input.data)).toBe(before);
  });

  it("export: the request draws no analysis curves either (the shared predicate)", () => {
    const wire = { seriesStyles: styles, waterfall: 0, waterfallDx: 0, xScale: "linear", yScale: "linear", y2Keys: null, topAff: aff };
    expect(curveXOn(wire, [0, 1])).toBe(true);
    expect(curveXOn({ ...wire, topAff: null }, [0, 1])).toBe(false); // left out instead
  });

  it("fit preview, gadget markers and point labels say 'not drawn' for it", () => {
    expect(hasCurveOffset(styles[1])).toBe(true);
    expect(previewShifted(0, styles)).toBe(true);
    const why = markerWhy({ datasets: [DS], activeId: "d1", xKey: null, yKeys: [0, 1], seriesOrder: null, exchangeXY: false, seriesStyles: styles, waterfall: 0, waterfallDx: 0 }, 1);
    expect(why).toMatch(/top X axis/);
    expect(previewShifted(0, {})).toBe(false);
  });
});
