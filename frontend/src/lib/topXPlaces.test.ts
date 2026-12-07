// Curves flagged `topX`, place by place (lib/topXCurves.ts): in every drawing a flagged curve is either placed at its top-axis position by the
// ONE shared pair, or LEFT OUT -- never drawn at its raw X against the bottom axis. The export side runs through `buildFigureSpecFromDocument`,
// the seam a figure exported without being opened, a Library figure and its thumbnail, a duplicated plot, a template and a page panel all use.

import { describe, expect, it } from "vitest";

import { createFigureDocument } from "./figureDocument";
import { buildFigureSpecFromDocument } from "./figureSpec";
import { defaultPlotView, type PlotView } from "./plotview";
import { topXLeftOut, topXPlan } from "./topXCurves";
import type { Dataset } from "./types";

const DATASET: Dataset = {
  id: "d1", name: "two curves",
  data: { time: [10, 20, 30], values: [[1, 10], [2, 20], [3, 30]], labels: ["A", "B"], units: ["", ""], metadata: {} },
};
const TOP = { kind: "linear" as const, factor: 2, shift: 10, own: true };
const view = (over: Partial<PlotView> = {}): PlotView => ({
  ...defaultPlotView(), yKeys: [0, 1], xFmt: { mode: "auto", digits: 2, top: TOP }, seriesStyles: { 1: { topX: true } }, ...over,
});
const spec = (v: PlotView, ds: Dataset = DATASET) => buildFigureSpecFromDocument(createFigureDocument({ id: "c1", name: "T", datasetId: ds.id, view: v }), ds, "t", { fmt: "svg" });

describe("export: a figure built from a saved document (no stage open)", () => {
  it("places the flagged curve with the shared pair and keeps both curves", () => {
    const s = spec(view());
    expect(s.y_keys).toEqual([0, 1]);
    expect(s.curve_offsets?.[1]).toEqual({ x_factor: 0.5, x_offset: -5 });
    expect(s.curve_offsets?.[0]).toEqual({});
  });

  it.each<[string, Partial<PlotView>]>([
    ["no top axis (a duplicate or a template that lost it)", { xFmt: { mode: "auto", digits: 2 } }],
    ["a log bottom axis", { xScale: "log" }],
    ["exchanged X and Y", { exchangeXY: true }],
    ["a waterfall", { waterfall: 5 }],
    ["a second Y axis", { y2Keys: [0] }],
    ["a curve filled against another column", { seriesStyles: { 1: { topX: true }, 0: { fill: { vs: 1 } as never } } }],
  ])("leaves the flagged curve OUT with %s, and sends no X pair for it", (_n, over) => {
    const s = spec(view(over));
    expect(s.y_keys).not.toContain(1);
    expect(s.curve_offsets?.some((e) => e.x_factor !== undefined)).toBeFalsy();
  });

  it("places a curve with its own X column on a per-series-X sheet by mapping that X block, with no per-curve pair", () => {
    const ds: Dataset = { id: "d2", name: "T1 R1 T2 R2", columnDesignations: ["Y", "X", "Y"], data: { time: [10, 20, 30], values: [[1, 5, 7], [2, 6, 8], [3, 7, 9]], labels: ["R1", "T2", "R2"], units: ["", "", ""], metadata: {} } };
    const s = spec(view({ yKeys: [0, 2], seriesStyles: { 2: { topX: true } } }), ds);
    expect(s.y_keys).toContain(2);
    expect(s.dataset.time).toEqual([10, 20, 30, -2.5, -2, -1.5]); // R2's own T2 (5, 6, 7) at (v - 10) / 2: the data carry the position
    expect(s.curve_offsets?.some((e) => e.x_factor !== undefined)).toBeFalsy();
  });

  it("a stack, polar or statistics plot draws each curve on an axis of its own: the flag says nothing there", () => {
    expect(topXPlan(view({ stackMode: true })).alone).toBe(true);
    expect(spec(view({ stackMode: true })).y_keys).toContain(1);
  });

  it("an unflagged plot is exactly as before (no extra wire field, same keys)", () => {
    const s = spec(view({ seriesStyles: {}, xFmt: { mode: "auto", digits: 2 } }));
    expect(s.y_keys).toEqual([0, 1]);
    expect(s.curve_offsets).toBeUndefined();
  });
});

describe("the canvas rule (usePlotPayload) is the same pure function", () => {
  const styles = { 1: { topX: true as const }, 0: {} };
  it("places, or leaves out, by the same plan", () => {
    expect(topXLeftOut(topXPlan(view()), styles, true)).toEqual([]);
    expect(topXLeftOut(topXPlan(view()), styles, false)).toEqual([1]); // per-series-X blocks, offsets off, a fill
    expect(topXLeftOut(topXPlan(view({ xScale: "log" })), styles, true)).toEqual([1]);
    expect(topXLeftOut(topXPlan(view({ stackMode: true })), styles, true)).toEqual([]);
    expect(topXLeftOut(topXPlan(view()), { 1: { topX: true, vectors: { form: "xyxy" } as never } }, true)).toEqual([1]); // an arrow curve reads raw end columns
    expect(topXLeftOut(undefined, styles, true)).toEqual([1]);
  });
});
