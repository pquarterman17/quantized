// A waterfall on a LOG axis lifts by decades, not by an added step (owner decision 2026-12-22): curve k is drawn at value * 10^(slot * step), step
// being the waterfall fraction of the span in decades over the positive values of the log curves. The shape of every curve is kept (drawn / true is
// one constant along it), the canvas and the export wire carry the same factors, and a linear axis stays as it was. Synthetic data only.

import { describe, expect, it } from "vitest";

import { curveStage, type CurveOpts } from "./curveStage";
import { buildColumns, composeDisplayPayload, type DisplayCompose } from "./plotdata";
import type { CycleView } from "./seriesStyleCycle";
import type { DataStruct } from "./types";
import { waterfallLegendOrder, waterfallRowRank, waterfallStaggeredRows } from "./waterfallOffset";
import { decadeSpan, waterfallPlan, type PlanScales } from "./waterfallPlan";
import { waterfallWire } from "./waterfallWire";

const Q = [0.01, 0.02, 0.03, 0.04, 0.05];
// Two fields, ++ and -- each: decays over four orders of magnitude, the 5 T field 0.01 times the 1 T field.
const ROWS = Q.map((_, r) => [10 ** -(r * 0.5), 0.9 * 10 ** -(r * 0.5), 0.01 * 10 ** -(r * 0.5), 0.009 * 10 ** -(r * 0.5)]);
const data = (values: number[][] = ROWS): DataStruct => ({ time: Q, values, labels: ["1 T R++", "1 T R--", "5 T R++", "5 T R--"], units: ["", "", "", ""], metadata: {} });
const VIEW = { xKey: null, yKeys: null, groupKey: null, stackMode: false, polarMode: false, statMode: false, facetKey: null, y2Keys: null } as unknown as CycleView;
const OVERLAYS = { fitOverlay: null, baselineOverlay: null, peakOverlay: null, derivOverlay: null };
const OFF: DisplayCompose = { id: "g", waterfall: 0, dropped: new Set(), excludedDisplay: "hide", fitOverlay: null, baselineOverlay: null, peakOverlay: null, derivOverlay: null, selection: null };
const NONE = new Map();
const COMP = { errorBars: NONE, errorSpans: NONE, colorByColumns: NONE };
const LOG: PlanScales = { yScale: "log", y2Keys: null };
const CH = [0, 1, 2, 3];

/** What the canvas draws: the plan's stagger in compose, then the curves' own Y factors (the stage the hook runs). */
function canvas(d: DataStruct, fraction: number, scales: PlanScales) {
  const fetched = buildColumns(d, null, null, CH);
  const plan = waterfallPlan({ data: d, payload: fetched, plotted: CH, fraction, scales });
  const composed = composeDisplayPayload(fetched, { ...OFF, waterfall: fraction, stagger: plan.stagger, plotted: CH });
  const cur: CurveOpts = { seriesStyles: plan.styles ?? {}, plotted: CH, xScale: "linear", yScale: scales.yScale, y2Scale: scales.y2Scale, y2Keys: scales.y2Keys, overlays: OVERLAYS };
  const staged = plan.styles ? curveStage(composed, 4, COMP, cur).displayPayload : composed;
  return { plan, composed, staged };
}
const wire = (d: DataStruct, fraction: number, scales: PlanScales) =>
  waterfallWire({ data: d, canvasChannels: CH, positions: CH, fraction, view: VIEW, groupCol: null, scales });
const col = (p: { data: unknown }, c: number) => (p.data as (number | null)[][])[c];

describe("a waterfall on a log axis lifts by decades", () => {
  const span = Math.log10(1) - Math.log10(0.009 * 10 ** -2); // the positive values run 1 down to 9e-5: log10(1 / 9e-5)
  it("the step is the fraction of the span in decades, independently calculated; the slots are 0, 0, 1, 1", () => {
    expect(decadeSpan((CH.map((c) => ROWS.map((r) => r[c])) as number[][]))).toBeCloseTo(span, 12);
    const { plan, staged } = canvas(data(), 0.25, LOG);
    expect(plan.slots).toEqual([0, 0, 1, 1]);
    const f = 10 ** (0.25 * span);
    const aff = (i: number) => staged.series[i].aff;
    expect(aff(0)).toBeUndefined();
    expect(aff(1)).toBeUndefined();
    expect(aff(2)![0]).toBeCloseTo(f, 9);
    expect(aff(3)![0]).toBe(aff(2)![0]);
  });

  it("keeps the shape: drawn / true is one constant along each curve, and 1 T ++ and -- lie together", () => {
    const { staged } = canvas(data(), 0.25, LOG);
    for (const c of [3, 4]) {
      const ratios = ROWS.map((r, i) => (col(staged, c)[i] as number) / r[c - 1]);
      for (const q of ratios) expect(q).toBeCloseTo(ratios[0], 9);
    }
    expect(col(staged, 1)).toEqual(ROWS.map((r) => r[0])); // the first measurement does not move
    expect(col(staged, 3)[0]).toBeGreaterThan(ROWS[0][2]); // the second does
    expect(waterfallStaggeredRows(staged)).toBe(4);
    expect(waterfallLegendOrder(4, 4, waterfallRowRank(staged))).toEqual([2, 3, 0, 1]); // top measurement first, ++ before --
  });

  it("the export wire carries the same factors, and the slots for the legend; no additive offset", () => {
    const { staged } = canvas(data(), 0.25, LOG);
    const w = wire(data(), 0.25, LOG);
    expect(w.waterfall_offsets).toBeUndefined();
    expect(w.waterfall_slots).toEqual([0, 0, 1, 1]);
    const f = w.curve_offsets!.map((e) => e.y_factor ?? 1);
    expect(f.slice(0, 2)).toEqual([1, 1]);
    expect(f[2]).toBe(staged.series[2].aff![0]);
    expect(f[3]).toBe(staged.series[3].aff![0]);
  });

  it("uses the span the live canvas published when there is one", () => {
    const w = waterfallWire({ data: data(), canvasChannels: CH, positions: CH, fraction: 0.5, view: VIEW, groupCol: null, scales: LOG, logSpan: 2 });
    expect(w.curve_offsets![2].y_factor).toBeCloseTo(10 ** 1, 12);
  });
});

describe("the axis decides", () => {
  it("a linear axis is the additive step it always was: no factor, no slots on the wire", () => {
    const lin: PlanScales = { yScale: "linear", y2Keys: null };
    const { plan, staged } = canvas(data(), 0.25, lin);
    expect(plan.styles).toBeUndefined();
    const shift = (staged.yShift ?? []).slice(1);
    expect(shift[0]).toBe(0);
    expect(shift[2]).toBeGreaterThan(0);
    const w = wire(data(), 0.25, lin);
    expect(w.waterfall_offsets).toEqual(shift);
    expect(w.curve_offsets).toBeUndefined();
    expect(w.waterfall_slots).toBeUndefined();
  });

  it("switching the axis re-steps at once: the same data, log then linear then log", () => {
    const d = data();
    const kinds = ["log", "linear", "log"].map((yScale) => canvas(d, 0.25, { yScale, y2Keys: null }).plan.styles !== undefined);
    expect(kinds).toEqual([true, false, true]);
  });

  it("one log and one linear axis: each curve follows its own axis, on shared slots", () => {
    const mixed: PlanScales = { yScale: "linear", y2Scale: "log", y2Keys: [2, 3] };
    const { plan, staged } = canvas(data(), 0.25, mixed);
    expect(Object.keys(plan.styles!).map(Number)).toEqual([2, 3]); // only the right-axis (log) curves take a factor
    expect((staged.yShift ?? []).slice(1, 3)).toEqual([0, 0]); // the linear curves are the first measurement: not lifted
    const w = wire(data(), 0.25, mixed);
    expect(w.waterfall_offsets).toEqual([0, 0, 0, 0]); // the linear curves' lift is the first slot's, zero
    expect(w.curve_offsets![2].y_factor).toBe(staged.series[2].aff![0]);
    expect(w.waterfall_slots).toEqual([0, 0, 1, 1]);
  });

  it("the left axis linear and a different measurement on it is lifted by its own additive step", () => {
    const d: DataStruct = { ...data(), labels: ["1 T R++", "5 T R++", "1 T R--", "5 T R--"] };
    const mixed: PlanScales = { yScale: "linear", y2Scale: "log", y2Keys: [2, 3] }; // slots 0, 1, 0, 1
    const { plan, staged } = canvas(d, 0.25, mixed);
    expect(plan.slots).toEqual([0, 1, 0, 1]);
    expect((staged.yShift ?? [])[2]).toBeGreaterThan(0); // curve 1 is linear and in slot 1
    expect(plan.styles![3]).toBeDefined(); // curve 3 is log and in slot 1
    expect(plan.styles![2]).toBeUndefined(); // curve 2 is log but in slot 0
  });
});

describe("zeros, negatives and nothing to measure", () => {
  it("a zero or negative value rides along (drawn = true * factor), and only positives set the span", () => {
    const rows = ROWS.map((r, i) => (i === 1 ? [0, -0.5, r[2], r[3]] : r));
    const { staged, plan } = canvas(data(rows), 0.25, LOG);
    const f = plan.styles![2].yFactor!;
    expect(col(staged, 3)[1]).toBeCloseTo(rows[1][2] * f, 12);
    expect(staged.series[0].aff).toBeUndefined();
    expect(col(staged, 1)[1]).toBe(0);
    expect(col(staged, 2)[1]).toBe(-0.5);
  });

  it("no positive value, or one value alone: no stagger and no crash", () => {
    const none = data(ROWS.map(() => [0, -1, 0, -2]));
    expect(canvas(none, 0.25, LOG).plan.styles).toBeUndefined();
    expect(wire(none, 0.25, LOG).curve_offsets).toBeUndefined();
    const flat = data(ROWS.map(() => [3, 3, 3, 3]));
    expect(canvas(flat, 0.25, LOG).plan.styles).toBeUndefined();
    expect(wire(flat, 0.25, LOG)).toEqual({});
    expect(decadeSpan([])).toBe(0);
  });

  it("one measurement only: nothing to lift, on the canvas and on the wire", () => {
    const one = { ...data(), labels: ["R++", "R--", "R++ fit", "R-- fit"] };
    const { plan } = canvas(one, 0.25, LOG);
    expect(plan.slots).toEqual([0, 0, 0, 0]);
    expect(plan.styles).toBeUndefined();
    expect(wire(one, 0.25, LOG)).toEqual({});
  });
});
