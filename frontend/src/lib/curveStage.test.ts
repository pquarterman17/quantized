// The canvas stage of a curve's own offset and factor (lib/curveStage.ts): every column built from a curve moves with it (its ghost, its
// selection mark, its analysis overlay by binding), whiskers scale, an X part lays the curves out in blocks, and the read-out takes it all back off.

import { describe, expect, it } from "vitest";

import type { CurveOpts } from "./curveStage";
import { expandWaterfallX } from "./waterfallX";
import { composeDisplayPayload, buildColumns } from "./plotdata";
import type { Dataset } from "./types";

const DS: Dataset = {
  id: "d1", name: "ds",
  data: { time: [1, 2, 3], values: [[1, 10], [2, 20], [3, 30]], labels: ["A", "B"], units: ["", ""], metadata: {} },
};
const NO = { fitOverlay: null, baselineOverlay: null, peakOverlay: null, derivOverlay: null };
const none = () => ({ errorBars: new Map(), errorSpans: new Map(), colorByColumns: new Map() });
const opts = (styles: CurveOpts["seriesStyles"], extra: Partial<CurveOpts> = {}): CurveOpts => ({
  seriesStyles: styles, plotted: [0, 1], xScale: "linear", yScale: "linear", y2Keys: null, overlays: NO, ...extra,
});
const compose = (o: Partial<Parameters<typeof composeDisplayPayload>[1]> = {}) =>
  composeDisplayPayload(buildColumns(DS.data, null, null, [0, 1]), {
    id: "d1", waterfall: 0, dropped: new Set(), excludedDisplay: "hide", fitOverlay: null, baselineOverlay: null, peakOverlay: null, derivOverlay: null, selection: null, ...o,
  });
const cols = (p: { data: unknown }) => p.data as unknown as (number | null)[][];

describe("curveStage", () => {
  it("a plot nobody offset comes back as the same object", () => {
    const p = compose();
    const out = expandWaterfallX(p, 2, 0, none(), undefined, opts({ 0: { yFactor: 1 } }));
    expect(out.displayPayload).toBe(p);
  });

  it("Y: the curve, its excluded ghost and its selection mark move together; the data do not", () => {
    const p = compose({ dropped: new Set([1]), excludedDisplay: "grey", selection: { datasetId: "d1", rows: [2] } });
    const before = JSON.stringify(cols(p));
    const out = expandWaterfallX(p, 2, 0, none(), undefined, opts({ 0: { yOffset: 100, yFactor: 2 } })).displayPayload;
    const c = cols(out);
    expect(c[1]).toEqual([102, undefined, 106]); // A: 2*v + 100, row 1 excluded (`undefined`: the line joins across it)
    expect(c[3]).toEqual([null, 104, null]); // A (excluded) ghost
    expect(c[2]).toEqual([10, undefined, 30]); // B untouched
    const mark = out.series.findIndex((s) => s.selected && s.label.startsWith("A"));
    expect(c[mark + 1]).toEqual([null, null, 106]); // the selection mark of A
    expect(out.series[0].aff).toEqual([2, 100]);
    expect(out.series[1].aff).toBeUndefined();
    expect(JSON.stringify(cols(p))).toBe(before); // the input payload is not mutated
  });

  it("a fit overlay follows the curve it is bound to, not the first one", () => {
    const fit = { datasetId: "d1", binding: { yKey: 1, xKey: null } as never, y: [11, 21, 31] };
    const p = compose({ fitOverlay: fit });
    const out = expandWaterfallX(p, 2, 0, none(), undefined, opts({ 1: { yOffset: -5 } }, { overlays: { ...NO, fitOverlay: fit } })).displayPayload;
    expect(cols(out)[3]).toEqual([6, 16, 26]);
    expect(out.series[2].aff).toEqual([1, -5]);
  });

  it("a log axis reads the offset as decades; the right axis uses its own scale", () => {
    const p = compose();
    const lin = expandWaterfallX(p, 2, 0, none(), undefined, opts({ 0: { yOffset: 2 } }, { yScale: "log", y2Keys: [1], y2Scale: "linear" })).displayPayload;
    expect(cols(lin)[1]).toEqual([100, 200, 300]);
    const right = expandWaterfallX(p, 2, 0, none(), undefined, opts({ 1: { yOffset: 2 } }, { yScale: "log", y2Keys: [1], y2Scale: "linear" })).displayPayload;
    expect(cols(right)[2]).toEqual([12, 22, 32]);
  });

  it("whiskers scale by |factor|; a flipped curve swaps plus and minus", () => {
    const span = { axis: "y" as const, plus: [1, 1, 1], minus: [0.5, 0.5, 0.5] };
    const out = expandWaterfallX(compose(), 2, 0, { ...none(), errorBars: new Map([[1, [1, 1, 1]]]), errorSpans: new Map([[1, [span]]]) }, undefined, opts({ 0: { yFactor: -2 } }));
    expect(out.errorBars.get(1)).toEqual([2, 2, 2]);
    expect(out.errorSpans.get(1)![0]).toMatchObject({ plus: [1, 1, 1], minus: [2, 2, 2] });
  });

  it("the SIMS decade offset of a curve keeps its Y", () => {
    const p = compose();
    const out = expandWaterfallX(p, 2, 0, none(), undefined, opts({ 0: { logOffset: 2, yOffset: 50 } })).displayPayload;
    expect(out).toBe(p);
  });

  it("an arrow curve takes no offset, and a fill against another column keeps every X", () => {
    const p = compose();
    const arrow = { vectors: { x2: 1, y2: 1 } } as never;
    expect(expandWaterfallX(p, 2, 0, none(), undefined, opts({ 0: { yOffset: 5, vectors: arrow } })).displayPayload).toBe(p);
    const out = expandWaterfallX(p, 2, 0, none(), undefined, opts({ 0: { fill: { vs: 1 } }, 1: { xOffset: 5, yOffset: 1 } })).displayPayload;
    expect(out.blockRows).toBeUndefined();
    expect(cols(out)[2]).toEqual([11, 21, 31]); // Y still moves
  });

  it("a second Y axis keeps the X identity", () => {
    const out = expandWaterfallX(compose(), 2, 0, none(), undefined, opts({ 1: { xOffset: 5 } }, { y2Keys: [1] })).displayPayload;
    expect(cols(out)[0]).toEqual([1, 2, 3]);
    expect(out.blockRows).toBeUndefined();
  });

  it("X: one block per curve, overlays blanked, the read-out inverse recorded", () => {
    const fit = { datasetId: "d1", binding: { yKey: 0, xKey: null } as never, y: [1, 2, 3] };
    const p = compose({ fitOverlay: fit });
    const out = expandWaterfallX(p, 2, 0, none(), undefined, opts({ 1: { xOffset: 0.5, xFactor: 2 } }, { overlays: { ...NO, fitOverlay: fit } })).displayPayload;
    const c = cols(out);
    expect(c[0]).toEqual([1, 2, 3, 2.5, 4.5, 6.5]);
    expect(out.blockRows).toBe(3);
    expect(out.xAff).toEqual([[1, 0], [2, 0.5]]);
    expect(c[3].every((v) => v === null)).toBe(true); // the fit has no known block
  });
});
