import { describe, expect, it } from "vitest";

import { hiddenRangeNote } from "./recipeRangeNote";
import { anyRangeFixed, fixedRangesHideEverything } from "./rangeHidesAll";
import type { PlotPayload } from "./plotdata";
import type { Dataset } from "./types";

const payload = (x: number[], ys: number[][], axes: number[] = ys.map(() => 0)): PlotPayload => ({
  data: [x, ...ys] as unknown as PlotPayload["data"],
  series: ys.map((_, i) => ({ label: `s${i}`, unit: "", axis: axes[i] })),
  xLabel: "x",
  xUnit: "",
});
const p = payload([1, 2, 3, 4], [[10, 20, 30, 40]]);

describe("fixedRangesHideEverything", () => {
  it("is false with no fixed range, or when any point is inside", () => {
    expect(fixedRangesHideEverything(p, {})).toBe(false);
    expect(fixedRangesHideEverything(p, { xLim: [2, 3] })).toBe(false);
    expect(fixedRangesHideEverything(p, { xLim: [2, 3], yLim: [25, 35] })).toBe(false);
  });
  it("is true when X alone, Y alone, or the pair together leaves no point", () => {
    expect(fixedRangesHideEverything(p, { xLim: [100, 200] })).toBe(true);
    expect(fixedRangesHideEverything(p, { yLim: [1000, 2000] })).toBe(true);
    expect(fixedRangesHideEverything(p, { xLim: [1, 1.5], yLim: [35, 45] })).toBe(true); // each leaves points, together none
  });
  it("treats a half-open range's free side as unbounded, and a reversed pair as the same range", () => {
    expect(fixedRangesHideEverything(p, { xLim: [3, null] })).toBe(false);
    expect(fixedRangesHideEverything(p, { xLim: [null, 0] })).toBe(true);
    expect(fixedRangesHideEverything(p, { xLim: [4, 1] })).toBe(false);
  });
  it("answers a right-axis curve to the right range, and never decides on an overlay or a payload without points", () => {
    const two = payload([1, 2], [[1, 2], [100, 200]], [0, 1]);
    expect(fixedRangesHideEverything(two, { yLim: [0, 5], y2Lim: [0, 5] })).toBe(false); // the left curve is inside yLim
    expect(fixedRangesHideEverything(two, { yLim: [50, 60], y2Lim: [0, 5] })).toBe(true);
    expect(fixedRangesHideEverything(payload([], [[]]), { xLim: [0, 1] })).toBe(false);
    const withFit = { ...p, series: [...p.series, { label: "fit", unit: "", overlay: true }], data: [...p.data, [10, 20, 30, 40]] as unknown as PlotPayload["data"] };
    expect(fixedRangesHideEverything(withFit, { xLim: [100, 200] })).toBe(true);
  });
  it("ignores non-finite points", () => {
    expect(fixedRangesHideEverything(payload([1, NaN, 3], [[1, 2, NaN]]), { xLim: [2, 2.5] })).toBe(true);
  });
  it("anyRangeFixed is false for an all-auto half-open pair", () => {
    expect(anyRangeFixed({ xLim: [null, null] })).toBe(false);
    expect(anyRangeFixed({ yLim: [null, 3] })).toBe(true);
  });
});

describe("hiddenRangeNote says all, not most, when no point is left", () => {
  const ds = (time: number[]): Dataset => ({ id: "d", name: "d", data: { time, values: time.map((t) => [t * 10]), labels: ["y"], units: [""], metadata: {} } });
  const scan = [1, 2, 3, 4];
  it("names all for X alone and Y alone, most when some remain", () => {
    expect(hiddenRangeNote(ds(scan), { xKey: null, yKeys: null, xLim: [100, 200], yLim: null })).toContain("hides all of this data");
    expect(hiddenRangeNote(ds(scan), { xKey: null, yKeys: null, xLim: null, yLim: [1000, 2000] })).toContain("hides all of this data");
    expect(hiddenRangeNote(ds(scan), { xKey: null, yKeys: null, xLim: [4, 100], yLim: null })).toContain("hides most of this data");
  });
  it("names the pair when each range alone leaves points but together they leave none", () => {
    const note = hiddenRangeNote(ds(scan), { xKey: null, yKeys: null, xLim: [1, 2], yLim: [30, 40] });
    expect(note).toBe("its fixed X and Y ranges together hide all of this data");
    expect(hiddenRangeNote(ds(scan), { xKey: null, yKeys: null, xLim: [1, 2.5], yLim: [5, 25] })).toBe("");
  });
});
