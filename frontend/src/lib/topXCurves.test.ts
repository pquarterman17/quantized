// Curves read on the second (top) X axis (item 54, P31 kind b): the one resolved affine, its refusals, the canvas stage, the export wire and
// the saved file's rung. The top axis is `top = factor * x + shift`, so a curve with top value v is drawn at x = (v - shift) / factor.

import { describe, expect, it } from "vitest";

import type { AxisFormat } from "./axisFormat";
import { sanitizeAxisExtras } from "./axisFormatRead";
import { curveEntry, curveOffsetWire } from "./curveOffsets";
import type { CurveOpts } from "./curveStage";
import { topXAff, type TopXView } from "./topXCurves";
import { topXCurveRefusal, topXRefusal } from "./topXReasons";
import { composeDisplayPayload, buildColumns } from "./plotdata";
import { expandWaterfallX } from "./waterfallX";
import { topTicks } from "./axisTop";
import type { Dataset } from "./types";

const view = (over: Partial<TopXView> = {}, top: AxisFormat["top"] = { kind: "linear", factor: 2, shift: 10, own: true }): TopXView => ({
  xFmt: { mode: "auto", digits: 2, top }, xScale: "linear", y2Keys: null, waterfall: 0, waterfallDx: 0, stackMode: false, polarMode: false, statMode: false, exchangeXY: false, groupKey: null, facetKey: null, ...over,
});

describe("topXAff and topXRefusal", () => {
  it("is the inverse of the top axis' own map", () => {
    const [f, o] = topXAff(view())!;
    expect(f * 30 + o).toBeCloseTo(10, 12); // top value 30 sits at x = 10: (30 - 10) / 2
    expect(topXRefusal(view())).toBeNull();
    // the top axis labels at that x read the same value: one map, two readers
    const labelled = topTicks({ kind: "linear", factor: 2, shift: 10 }, 0, 20).find((t) => Math.abs(t.pos - 10) < 1e-9);
    expect(labelled?.value).toBe(30);
  });

  it.each<[string, Partial<TopXView>, RegExp]>([
    ["a log bottom axis with a shift", { xScale: "log" }, /linear bottom X axis/],
    ["an X break", { xFmt: { mode: "auto", digits: 2, breaks: [[1, 2]], top: { kind: "linear", factor: 2, own: true } } }, /X break/],
    ["a date X", { xFmt: { mode: "date", digits: 2, top: { kind: "linear", factor: 2, own: true } } as AxisFormat }, /date or time/],
    ["exchanged X and Y", { exchangeXY: true }, /exchanged/],
    ["a waterfall", { waterfall: 5 }, /waterfall/],
    ["a stack", { stackMode: true }, /no second X axis/],
    ["a group", { groupKey: 3 }, /grouped or faceted/],
  ])("refuses %s with the reason, and draws nothing moved", (_n, over, why) => {
    expect(topXRefusal(view(over))).toMatch(why);
    expect(topXAff(view(over))).toBeNull();
  });

  it("takes a log bottom axis when the map is a plain factor", () => {
    const plain = view({ xScale: "log" }, { kind: "linear", factor: 4, own: true });
    expect(topXRefusal(plain)).toBeNull();
    expect(topXAff(plain)).toEqual([0.25, -0]);
    expect(topXRefusal(view({ xScale: "log" }, { kind: "linear", factor: -4, own: true }))).toMatch(/log one/);
  });

  it("refuses without the Curves switch, with a zero factor, and for a second-Y curve", () => {
    expect(topXRefusal(view({}, { kind: "linear", factor: 2 }))).toMatch(/Curves can use it/);
    expect(topXRefusal(view({}, { kind: "reciprocal", own: true } as never))).toMatch(/Linear/);
    expect(topXCurveRefusal(view({ y2Keys: [1] }), 1)).toMatch(/second Y/);
    expect(topXCurveRefusal(view(), 0)).toBeNull();
  });

  it("the sanitizer keeps `own` on a linear top axis only", () => {
    expect(sanitizeAxisExtras({ mode: "auto", digits: 2, top: { kind: "linear", factor: 2, own: true } }).top).toMatchObject({ own: true });
    expect(sanitizeAxisExtras({ mode: "auto", digits: 2, top: { kind: "reciprocal", own: true } as never }).top).not.toHaveProperty("own");
  });
});

const DS: Dataset = { id: "d1", name: "ds", data: { time: [10, 20, 30], values: [[1, 10], [2, 20], [3, 30]], labels: ["A", "B"], units: ["", ""], metadata: {} } };
const NO = { fitOverlay: null, baselineOverlay: null, peakOverlay: null, derivOverlay: null };
const none = () => ({ errorBars: new Map(), errorSpans: new Map(), colorByColumns: new Map() });
const compose = () => composeDisplayPayload(buildColumns(DS.data, null, null, [0, 1]), { id: "d1", waterfall: 0, dropped: new Set(), excludedDisplay: "hide", fitOverlay: null, baselineOverlay: null, peakOverlay: null, derivOverlay: null, selection: null });
const opts = (over: Partial<CurveOpts>): CurveOpts => ({ seriesStyles: { 1: { topX: true } }, plotted: [0, 1], xScale: "linear", yScale: "linear", y2Keys: null, overlays: NO, ...over });

describe("the canvas stage and the export wire read the same affine", () => {
  it("draws only the flagged curve at its top-axis position, and the read-out names the top axis", () => {
    const aff = topXAff(view())!;
    const out = expandWaterfallX(compose(), 2, 0, none(), undefined, opts({ topAff: aff })).displayPayload;
    const xs = (out.data as unknown as number[][])[0];
    expect(xs.slice(0, 3)).toEqual([10, 20, 30]); // A is on the bottom axis
    expect(xs.slice(3).map((v) => Math.round(v * 1e9) / 1e9)).toEqual([0, 5, 10]); // B: top values 10, 20, 30 -> (v - 10) / 2
    expect(out.xAff?.[1]).toEqual(aff);
    expect(out.xTop).toEqual([false, true]);
  });

  it("with a refused view nothing moves (the same payload object)", () => {
    const p = compose();
    expect(expandWaterfallX(p, 2, 0, none(), undefined, opts({})).displayPayload).toBe(p);
  });

  it("the export wire carries the same pair for the flagged curve only", () => {
    const aff = topXAff(view())!;
    const wire = { seriesStyles: { 1: { topX: true as const } }, waterfall: 0, waterfallDx: 0, xScale: "linear", yScale: "linear", y2Keys: null, topAff: aff };
    expect(curveEntry(wire, 1, true)).toEqual({ x_factor: aff[0], x_offset: aff[1] });
    expect(curveEntry(wire, 0, true)).toEqual({});
    expect(curveEntry({ ...wire, topAff: null }, 1, true)).toEqual({}); // refused: drawn on the bottom axis
    const sent = curveOffsetWire({ plotted: [0, 1], view: wire, cycle: { groupKey: null, facetKey: null, stackMode: false, polarMode: false, statMode: false, xKey: null, yKeys: [0, 1] }, groupCol: null, perSeriesX: false });
    expect(sent.curve_offsets?.[1]).toEqual({ x_factor: aff[0], x_offset: aff[1] });
  });
});
