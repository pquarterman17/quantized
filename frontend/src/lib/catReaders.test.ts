// The readers that work in data units look at the category levels of the axis a curve belongs to (Y1, Y2 or Y3+), and a hidden series
// counts toward an axis' levels on the export as it does on the screen (item 54, P6).

import { describe, expect, it, vi } from "vitest";

import { hasYCategories, onCategoryAxis, yAxisLevels } from "./catAxes";
import { withAxisCategories, extraCatSpec } from "./catExtraY";
import { catSpec } from "./figureCatSpec";
import { withFitPreview } from "./fitPreviewCurve";
import { newExtraYAxis } from "./multiY";
import { exportExtraYAxes } from "./multiYWire";
import { overlayInputs } from "./plotOverlaysDraw";
import { planSliceFilter } from "./plotSlice";
import type { PlotPayload } from "./plotdata";
import type { RebindState } from "./curveRebind";
import type { Dataset, DataStruct } from "./types";

vi.mock("./api/http", () => ({ postJSON: vi.fn() }));

const N = Number.NaN;
const auto = { mode: "auto" as const, digits: 2 };
const picked = { ...auto, category: true as const };

const levels = { yCategories: undefined, y2Categories: ["a"], extraCategories: { 3: ["x", "y"] } };

describe("which axis shows levels", () => {
  it("reads Y1, Y2 and Y3+ by the series' axis index", () => {
    expect(yAxisLevels({ yCategories: ["q"] }, 0)).toEqual(["q"]);
    expect(yAxisLevels(levels, undefined)).toBeUndefined();
    expect(yAxisLevels(levels, 1)).toEqual(["a"]);
    expect(yAxisLevels(levels, 2)).toEqual(["x", "y"]);
    expect(yAxisLevels(levels, 3)).toBeUndefined(); // Y4 is numeric
    expect(onCategoryAxis(levels, { axis: 2 })).toBe(true);
    expect(onCategoryAxis(levels, { axis: 0 })).toBe(false);
    expect(hasYCategories(levels)).toBe(true);
    expect(hasYCategories({})).toBe(false);
    expect(hasYCategories({ extraCategories: {} })).toBe(false);
  });
});

const payload = (over: Partial<PlotPayload> = {}): PlotPayload =>
  ({
    data: [[1, 2, 3], [1, 2, 3], [0, 1, 0], [0, 1, 1]] as unknown as PlotPayload["data"],
    series: [{ label: "A", unit: "", axis: 0 }, { label: "B", unit: "", axis: 1 }, { label: "C", unit: "", axis: 2 }],
    xLabel: "x", xUnit: "", ...over,
  }) as PlotPayload;

describe("overlays", () => {
  it("leave out the curves on a category Y2 and a category Y3+, and keep the numeric ones", () => {
    const r = overlayInputs(payload({ y2Categories: ["a", "b"], extraCategories: { 3: ["x", "y"] } }), undefined, undefined);
    expect("series" in r && r.series.map((s) => s.label)).toEqual(["A"]);
  });
  it("keep a numeric Y3 curve beside a category Y2, and say why when nothing is left", () => {
    const r = overlayInputs(payload({ y2Categories: ["a", "b"] }), undefined, undefined);
    expect("series" in r && r.series.map((s) => s.label)).toEqual(["A", "C"]);
    const only = payload({ extraCategories: { 3: ["x", "y"] }, series: [{ label: "C", unit: "", axis: 2 }], data: [[1, 2, 3], [0, 1, 0]] as unknown as PlotPayload["data"] });
    expect(overlayInputs(only, undefined, undefined)).toEqual({ refusal: expect.stringContaining("no plotted curve") });
  });
});

describe("fit preview", () => {
  const curve = { datasetId: "d", xKey: null, expr: "p0 * x", params: [2] };
  const plotted = { datasetId: "d", xKey: null };
  it("is not drawn on a plot with a category Y2 or Y3+ axis (it has no axis of its own to place on levels), and is on a numeric one", () => {
    expect(withFitPreview(payload(), curve, plotted)!.series).toHaveLength(4);
    for (const over of [{ y2Categories: ["a"] }, { extraCategories: { 3: ["x"] } }]) {
      const p = payload(over);
      expect(withFitPreview(p, curve, plotted)).toBe(p);
    }
  });
});

describe("the slicer", () => {
  const ds: Dataset = { id: "d", name: "D", data: { time: [0, 1, 2], values: [[1, 10, 100], [2, 20, 200], [3, 30, 300]], labels: ["A", "B", "C"], units: ["", "", ""], metadata: {} } };
  const state = (over: object = {}) => ({ datasets: [ds], activeId: "d", xKey: null, yKeys: [1], seriesOrder: [], hiddenChannels: [], seriesLabels: {}, workbooks: [], y2Keys: [1], ...over }) as RebindState & { y2Keys: number[] };
  const box = { x: [0, 2] as [number, number], y: [5, 15] as [number, number], y2: [1, 3] as [number, number] };
  const call = (s: object, p: object) => planSliceFilter(state(s), box, p as never);

  it("filters on X alone, saying why, for the one curve on a category Y2 (its window is in positions)", () => {
    const out = call({}, { y2Categories: ["a", "b"] });
    expect(out.skippedY).toMatch(/shows categories/);
    expect(out.plan).toMatchObject({ ok: true, edits: [{ filter: [{ col: -1 }] }] });
    expect((out.plan as { edits: { filter: unknown[] }[] }).edits[0].filter).toHaveLength(1);
  });
  it("still uses Y2's edges for a numeric Y2", () => {
    expect(call({}, {}).skippedY).toBeNull();
  });
  it("never uses Y1's or Y2's edges for a curve on Y3+, category or not", () => {
    const view = { yKeys: [2], y2Keys: null, yAxes: [newExtraYAxis()], yAxisOf: { 2: 3 } };
    expect(call(view, {}).skippedY).toMatch(/no edge/);
    const cat = call(view, { extraCategories: { 3: ["x"] } });
    expect(cat.skippedY).toMatch(/shows categories/);
    expect((cat.plan as { edits: { filter: unknown[] }[] }).edits[0].filter).toHaveLength(1);
  });
  it("an axis number with no axis behind it (an orphan) stays on Y1", () => {
    expect(call({ yKeys: [2], y2Keys: null, yAxes: [], yAxisOf: { 2: 3 } }, {}).skippedY).toBeNull();
  });
});

// 0 left numbers, 1 and 3 numbers picked as Category on Y2 / Y3, 3 hidden.
const data = (): DataStruct => ({
  time: [1, 2, 3, 4],
  values: [[10, 5, 0, 100], [20, 7, 1, 300], [30, 5, 2, N], [40, 9, 0, 100]],
  labels: ["L", "Y", "W", "Z"], units: ["", "", "", ""], metadata: {},
});

describe("a hidden series and an axis' levels", () => {
  const live = { id: "d", name: "d", data: data() } as Dataset;
  const base = { xKey: null, xFmt: auto, yFmt: auto };

  it("Y2: the export names the levels the screen names, the hidden series' included", () => {
    const channels = [0, 1, 3];
    const col = (c: number) => data().values.map((r) => r[c]);
    const raw = { data: [data().time, col(0), col(1), col(3)], series: channels.map((c) => ({ label: `s${c}`, unit: "", axis: c === 0 ? 0 : 1 })), xLabel: "x", xUnit: "" } as unknown as PlotPayload;
    const screen = withAxisCategories(raw, data(), null, "continuous" as never, channels, { y2Keys: [1, 3], y: false, y2: true, extra: null }).y2Categories;
    const exp = catSpec({ ...base, y2Keys: [1, 3], y2Fmt: picked }, live, channels, false).y2_cat;
    expect(exp?.labels).toEqual(screen);
    expect(screen).toEqual(["5", "7", "9", "100", "300"]);
  });

  it("Y3+: y_axes[].cat names the levels the screen names, and the hidden series' channel is not left to Y1 or Y2", () => {
    const view = { yAxes: [{ ...newExtraYAxis(), fmt: picked }], yAxisOf: { 1: 3, 3: 3 }, yScale: "linear" as const, yFmt: auto, seriesLabels: {} };
    const channels = [0, 1, 3], plotted = [0, 1]; // channel 3 is hidden
    const out = exportExtraYAxes(view, plotted, data(), false, live, channels);
    expect(out.wire?.[0].keys).toEqual([1]); // only the drawn curve rides the axis
    expect(out.wire?.[0].cat?.labels).toEqual(["5", "7", "9", "100", "300"]);
    expect(out.taken.has(3)).toBe(false);
    expect(out.levelTaken.has(3)).toBe(true);
    const col = (c: number) => data().values.map((r) => r[c]);
    const raw = { data: [data().time, col(0), col(1), col(3)], series: channels.map((c) => ({ label: `s${c}`, unit: "", axis: 0 })), xLabel: "x", xUnit: "" } as unknown as PlotPayload;
    const screen = withAxisCategories(raw, data(), null, "continuous" as never, channels, { y2Keys: null, y: false, y2: null, extra: extraCatSpec(view.yAxes, view.yAxisOf) });
    expect(screen.extraCategories?.[3]).toEqual(out.wire?.[0].cat?.labels);
    // and Y1's export levels leave the hidden Y3 channel alone, as the screen does
    expect(catSpec({ ...base, y2Keys: null, yFmt: picked }, live, channels, false, out.levelTaken).y_cat?.labels).toEqual(["10", "20", "30", "40"]);
  });
});
