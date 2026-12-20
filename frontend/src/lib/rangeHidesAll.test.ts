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

describe("fixedRangesHideEverything: the line between two points is ink too", () => {
  const sparse = payload([0, 10], [[0, 10]]); // two points, one straight line across the plot
  it("is not blank when a zoom between two points still has the line crossing the view", () => {
    expect(fixedRangesHideEverything(sparse, { xLim: [4, 6], yLim: [4, 6] })).toBe(false); // the line passes through (5, 5)
    expect(fixedRangesHideEverything(sparse, { xLim: [4, 6] })).toBe(false);
    expect(fixedRangesHideEverything(sparse, { xLim: [4, 6], yLim: [8, 9] })).toBe(true); // the line is at y = 4..6 there
  });
  it("is blank for a symbols-only curve, which has no line", () => {
    const scatter = { ...sparse, series: [{ label: "s", unit: "", kind: "points" as const }] };
    expect(fixedRangesHideEverything(scatter, { xLim: [4, 6], yLim: [4, 6] })).toBe(true);
    expect(fixedRangesHideEverything(sparse, { xLim: [4, 6], yLim: [4, 6] }, { styles: [{ width: 0 }] })).toBe(true);
    expect(fixedRangesHideEverything(sparse, { xLim: [4, 6], yLim: [4, 6] }, { defaultTrace: "Scatter" })).toBe(true);
  });
  it("lets a stroke or a symbol just outside the box count as in view", () => {
    expect(fixedRangesHideEverything(payload([5], [[10.2]]), { xLim: [0, 10], yLim: [0, 10] })).toBe(false); // 2 % outside
    expect(fixedRangesHideEverything(payload([5], [[12]]), { xLim: [0, 10], yLim: [0, 10] })).toBe(true);
  });
  it("breaks the line at null and joins it across undefined", () => {
    const gap = payload([0, 5, 10], [[0, null, 10]] as unknown as number[][]);
    expect(fixedRangesHideEverything(gap, { xLim: [3, 7], yLim: [3, 7] })).toBe(true); // null: no line between the two points
    const joined = { ...gap, data: [[0, 5, 10], [0, undefined, 10]] as unknown as PlotPayload["data"] };
    expect(fixedRangesHideEverything(joined, { xLim: [3, 7], yLim: [3, 7] })).toBe(false); // undefined: the line joins across
  });
  it("judges a line on a log axis in drawn coordinates", () => {
    // (1, 1) to (1000, 1000) is straight on log-log: it passes through (31.6, 31.6) but not (500, 5)
    const line = payload([1, 1000], [[1, 1000]]);
    expect(fixedRangesHideEverything(line, { xLim: [20, 50], yLim: [20, 50] }, { xScale: "log", yScale: "log" })).toBe(false);
    expect(fixedRangesHideEverything(line, { xLim: [400, 600], yLim: [4, 6] }, { xScale: "log", yScale: "log" })).toBe(true);
    // the same limits on LINEAR axes: the line y = x crosses (500, 500), not (500, 5) either
    expect(fixedRangesHideEverything(line, { xLim: [400, 600], yLim: [4, 6] })).toBe(true);
    // a non-positive value on a log axis is a gap
    const withZero = payload([0, 10], [[1, 10]]);
    expect(fixedRangesHideEverything(withZero, { xLim: [1, 5], yLim: [1, 10] }, { xScale: "log" })).toBe(true);
  });
  it("says nothing when it cannot tell how the curve is drawn", () => {
    const hidden = { xLim: [100, 200] } as const;
    for (const style of [{ step: "post" }, { connect: "spline" }, { fill: "under" }, { bars: true }, { dropLines: "y" }, { errorBar: {} }, { colorBy: 1 }, { yOffset: 3 }]) {
      expect(fixedRangesHideEverything(p, hidden, { styles: [style as never] }), JSON.stringify(style)).toBe(false);
    }
    expect(fixedRangesHideEverything(p, hidden, { styles: [{ color: "red", width: 2, marker: true }] })).toBe(true); // a plain look is fine
    expect(fixedRangesHideEverything(p, hidden, { defaultTrace: "Step" })).toBe(false);
    expect(fixedRangesHideEverything(p, hidden, { moreInk: true })).toBe(false); // error bars, layers
    expect(fixedRangesHideEverything(p, hidden, { xScale: "sqrt" })).toBe(false);
    const y3 = payload([1, 2], [[1, 2], [3, 4]], [0, 2]);
    expect(fixedRangesHideEverything(y3, hidden)).toBe(false); // a Y3+ curve has its own range
    const band = { ...p, series: [{ label: "fit", unit: "", band: 1 }] };
    expect(fixedRangesHideEverything(band as unknown as PlotPayload, hidden)).toBe(false); // a filled band
    expect(fixedRangesHideEverything({ ...p, yShift: [0] }, hidden)).toBe(false); // waterfall
    expect(fixedRangesHideEverything({ ...p, xCategories: ["a"] }, hidden)).toBe(false); // bars
  });
  it("is not blank when a fit curve or other overlay is in view", () => {
    const withFit = {
      ...p,
      series: [...p.series, { label: "fit", unit: "", overlay: true }],
      data: [...p.data, [1000, 1000, 1000, 1000]] as unknown as PlotPayload["data"],
    };
    expect(fixedRangesHideEverything(withFit, { yLim: [900, 1100] })).toBe(false); // the data are out of view, the fit is in
    expect(fixedRangesHideEverything(withFit, { yLim: [5000, 6000] })).toBe(true);
  });
  it("uses only the bounding box for a curve too dense to follow, and says nothing when the box overlaps the view", () => {
    const n = 100_000;
    const x = Array.from({ length: n }, (_, i) => i / 1000);
    const dense = payload(x, [x.map((v) => Math.sin(v))]);
    expect(fixedRangesHideEverything(dense, { yLim: [10, 20] })).toBe(true); // |y| <= 1: the box misses the view
    expect(fixedRangesHideEverything(dense, { xLim: [10, 90], yLim: [0.99, 2] })).toBe(false); // crosses: some ink
    expect(fixedRangesHideEverything(dense, { xLim: [10, 90], yLim: [2, 3] })).toBe(true);
  });
  it("is cheap on 100k points even when every segment must be followed", () => {
    const n = 100_000;
    const x = Array.from({ length: n }, (_, i) => i);
    const stairs = payload(x, [x.map((v) => (v % 2 === 0 ? 0 : 1))]);
    const t0 = performance.now();
    for (let k = 0; k < 20; k += 1) fixedRangesHideEverything(stairs, { xLim: [500 + k, 520 + k], yLim: [5, 6] });
    const per = (performance.now() - t0) / 20;
    expect(per, `${per.toFixed(2)} ms per call`).toBeLessThan(25); // a loose backstop: a few ms in practice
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
  it("does not say all when a line between two points still crosses the view", () => {
    const two: Dataset = { id: "d", name: "d", data: { time: [0, 10], values: [[0], [10]], labels: ["y"], units: [""], metadata: {} } };
    const note = hiddenRangeNote(two, { xKey: null, yKeys: null, xLim: [4, 6], yLim: null });
    expect(note).toContain("every point of this data (a line between two points may still cross");
    expect(note).not.toContain("all of this data");
    const note2 = hiddenRangeNote(two, { xKey: null, yKeys: null, xLim: [4, 6], yLim: [4, 6] });
    expect(note2).toContain("every point of this data (a line between two points may still cross");
    expect(hiddenRangeNote(two, { xKey: null, yKeys: null, xLim: [4, 6], yLim: [8, 9] })).toContain("all of this data");
  });
});
