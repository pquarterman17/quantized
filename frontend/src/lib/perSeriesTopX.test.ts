// A curve with its own X data on the top X axis (item 54): the canvas and the export request place the same block at the same positions.
import { renderHook } from "@testing-library/react";
import { describe, expect, it } from "vitest";

import { usePerSeriesX } from "../components/Stage/usePerSeriesX";
import { R1, R2, T1, T2, t1r1t2r2 } from "../test/ownXFixture";
import { topXHidden } from "./figureSpecTopX";
import { perSeriesXSpec } from "./figureSpecPerSeriesX";
import { defaultPlotView } from "./plotview";
import { topXAff, topXPlan } from "./topXCurves";

const NO_OV = { fitOverlay: null, baselineOverlay: null, peakOverlay: null, derivOverlay: null };
const view = (styles: Record<number, { topX?: true }>) => ({
  ...defaultPlotView(),
  xKey: null,
  yKeys: [0, 2],
  hiddenChannels: [] as number[],
  xFmt: { mode: "auto" as const, digits: 2, top: { kind: "linear" as const, factor: 2, shift: 10, own: true as const } },
  seriesStyles: styles,
});

describe("a flagged curve with its own X column", () => {
  it("the canvas draws its block at the top axis' map, the other block untouched, with the read-out pair", () => {
    const v = view({ 2: { topX: true } });
    const aff = topXAff(v)!; // top = 2x + 10: a top value t sits at (t - 10) / 2
    const { result } = renderHook(() => usePerSeriesX(t1r1t2r2(), null, null, { yKeys: v.yKeys, seriesOrder: null, hiddenChannels: [], seriesStyles: v.seriesStyles, topPlan: topXPlan(v), ...NO_OV }));
    const out = result.current;
    expect(out.active!.data.time.slice(0, 4)).toEqual(T1); // R1 is on the bottom axis
    expect(out.active!.data.time.slice(4).map((t) => Math.round(t * 1e9) / 1e9)).toEqual(T2.map((t) => (t - 10) / 2));
    expect(out.topBlocks?.xAff).toEqual([[1, 0], aff]);
    expect(out.topBlocks?.xTop).toEqual([false, true]);
    expect(out.topBlocks?.leftOut).toEqual([]);
    expect(out.active!.data.values.map((r) => r[2]).slice(4)).toEqual(R2); // the values never change
    expect(R1.length).toBe(4);
  });

  it("the export request carries the same X and drops the flag of the curve it placed", () => {
    const v = view({ 2: { topX: true } });
    const canvas = renderHook(() => usePerSeriesX(t1r1t2r2(), null, null, { yKeys: v.yKeys, seriesOrder: null, hiddenChannels: [], seriesStyles: v.seriesStyles, topPlan: topXPlan(v), ...NO_OV })).result.current.active!;
    const ds = t1r1t2r2();
    const [st, data] = perSeriesXSpec(v, ds.data, undefined, { liveDataset: ds });
    expect(data.time).toEqual(canvas.data.time);
    expect(st.seriesStyles[2]?.topX).toBeUndefined();
    expect(topXHidden(st, true, null, null, ds, data)).toEqual([]); // nothing is left out of the request
  });

  it("a flagged curve that shares its X column with a bottom-axis curve is left out, not drawn in the wrong place", () => {
    const ds = t1r1t2r2();
    ds.columnDesignations = { 1: "X" };
    const v = { ...view({ 0: { topX: true } }), yKeys: [0, 2] }; // R1 flagged, but R2 is on T2: R1 is alone on T1, so it IS placed
    const alone = renderHook(() => usePerSeriesX(ds, null, null, { yKeys: v.yKeys, seriesOrder: null, hiddenChannels: [], seriesStyles: v.seriesStyles, topPlan: topXPlan(v), ...NO_OV })).result.current;
    expect(alone.topBlocks?.leftOut).toEqual([]);
    expect(alone.active!.data.time.slice(0, 4)).toEqual(T1.map((t) => (t - 10) / 2));
    // two curves on T1, one flagged: the block cannot be on both axes
    const shared = { ...ds, data: { ...ds.data, values: ds.data.values.map((_r, i) => [R1[i], T2[i], R2[i], R1[i] + 1]), labels: ["R1", "T2", "R2", "R1b"], units: ["", "", "", ""] }, columnDesignations: { 1: "X" as const } };
    const w = { ...view({ 3: { topX: true } }), yKeys: [0, 2, 3] };
    const out = renderHook(() => usePerSeriesX(shared, null, null, { yKeys: w.yKeys, seriesOrder: null, hiddenChannels: [], seriesStyles: w.seriesStyles, topPlan: topXPlan(w), ...NO_OV })).result.current;
    expect(out.topBlocks?.leftOut).toEqual([3]);
    expect(out.active!.data.time.slice(0, 4)).toEqual(T1); // nothing moved
  });
});
