// Tick labels from a column (P29) and the category axis on the export request (P6), through the real resolvers.

import { describe, expect, it } from "vitest";

import { catSpec } from "./figureCatSpec";
import { labelColumnGone, withLabelColumn } from "./labelColumn";
import { categoricalXPayload } from "./plotdata";
import type { PlotPayload } from "./plotdata";
import type { AxisFormat, DataStruct, Dataset } from "./types";

const auto: AxisFormat = { mode: "auto", digits: 2 };
const sheet = (labels: string[], rows: number[][], extra: Partial<DataStruct> = {}): DataStruct =>
  ({ time: rows.map((_, i) => i + 1), values: rows, labels, units: labels.map(() => ""), metadata: {}, ...extra }) as DataStruct;

describe("tick labels from a column", () => {
  const d = sheet(["Temp", "Phase"], [[10, 0], [20, 1], [30, 0], [20, 1]], { cat_levels: { 1: ["low", "high"] } });

  it("a tick at each row's value, the text of the column as its label; the first row of a position wins", () => {
    const out = withLabelColumn({ ...auto, labelFrom: "Phase" }, d, 0);
    expect(out.custom).toEqual({ at: [10, 20, 30], labels: ["low", "high", "low"] });
    expect(withLabelColumn({ ...auto, labelFrom: "Phase" }, d, -1).custom?.at).toEqual([1, 2, 3, 4]); // the sheet's own X
  });

  it("is kept by NAME: a column inserted before it, or moved, changes nothing", () => {
    const moved = sheet(["New", "Phase", "Temp"], d.values.map((r) => [99, r[1], r[0]]), { cat_levels: { 1: ["low", "high"] } });
    expect(withLabelColumn({ ...auto, labelFrom: "Phase" }, moved, 2).custom).toEqual({ at: [10, 20, 30], labels: ["low", "high", "low"] });
  });

  it("a column that is gone leaves the ticks automatic (and is reported); typed ticks win; no name changes nothing", () => {
    const gone = { ...auto, labelFrom: "Missing" };
    expect(withLabelColumn(gone, d, 0)).toBe(gone);
    expect(labelColumnGone(gone, d)).toBe(true);
    expect(labelColumnGone({ ...auto, labelFrom: "Phase" }, d)).toBe(false);
    const typed = { ...auto, labelFrom: "Phase", custom: { at: [5] } };
    expect(withLabelColumn(typed, d, 0)).toBe(typed);
    expect(withLabelColumn(auto, d, 0)).toBe(auto);
  });

  it("more than 50 rows are thinned to every k-th, numbers read as their text", () => {
    const big = sheet(["x", "n"], Array.from({ length: 120 }, (_, i) => [i, i * 2]));
    const out = withLabelColumn({ ...auto, labelFrom: "n" }, big, 0).custom!;
    expect(out.at.length).toBeLessThanOrEqual(50);
    expect(out.labels?.[1]).toBe(String(out.at[1] * 2));
  });
});

describe("a category axis on the export request", () => {
  const live = (d: DataStruct, channelTypes?: Dataset["channelTypes"]): Dataset => ({ id: "d", name: "d", data: d, ...(channelTypes ? { channelTypes } : {}) }) as unknown as Dataset;
  const d = sheet(["Word", "Num"], [[0, 5], [1, 1], [2, 3], [0, 1000]], { cat_levels: { 0: ["b", "a", "c"] }, level_order: { 0: [1, 0, 2] } });
  const st = (over: Partial<{ xKey: number | null; xFmt: AxisFormat; yFmt: AxisFormat; y2Keys: number[] | null }> = {}) => ({ xKey: 0, y2Keys: null, xFmt: auto, yFmt: auto, ...over });

  it("a text X column sends its levels in the column's order (a plot nobody touched: its codes were drawn before)", () => {
    expect(catSpec(st(), live(d), [1], false).x_cat).toEqual({ values: [1, 0, 2], labels: ["a", "b", "c"] });
  });

  it("a numeric X is a category only when picked; the left Y of a text column is one by itself", () => {
    expect(catSpec(st({ xKey: 1 }), live(d), [0], false).x_cat).toBeUndefined();
    expect(catSpec(st({ xKey: 1, xFmt: { ...auto, category: true } }), live(d), [0], false).x_cat).toEqual({ values: [1, 3, 5, 1000], labels: ["1", "3", "5", "1000"] });
    expect(catSpec(st({ xKey: 1 }), live(d), [0], false).y_cat?.labels).toEqual(["a", "b", "c"]);
    expect(catSpec(st({ xKey: 0 }), live(d), [1], false).y_cat).toBeUndefined();
    expect(catSpec(st({ xKey: 0, yFmt: { ...auto, category: true } }), live(d), [1], false).y_cat?.values).toEqual([1, 3, 5, 1000]);
    expect(catSpec(st({ xKey: 1 }), live(d), [0], true).y_cat).toBeUndefined(); // a split: the series are not the channels
  });

  it("Origin's own text X is read from the metadata, not sent", () => {
    const o = sheet(["Y"], [[1], [2]], { metadata: { x_category_labels: ["p", "q"] } });
    expect(catSpec(st({ xKey: null, xFmt: { ...auto, category: true } }), live(o), [0], false).x_cat).toBeUndefined();
  });
});

describe("the canvas: a numeric X picked as Category", () => {
  it("the sheet's own X gets its levels as positions, with gaps left out", () => {
    const d = sheet(["Y"], [[1], [2], [3]], {});
    const payload = { data: [[10, 30, 10], [1, 2, 3]], series: [{ label: "Y", unit: "", axis: 0 }], xLabel: "x", xUnit: "" } as unknown as PlotPayload;
    const out = categoricalXPayload(payload, { ...d, time: [10, 30, 10] }, null, "ordinal");
    expect(out.data[0]).toEqual([0, 1, 0]);
    expect(out.xCategories).toEqual(["10", "30"]);
    expect(categoricalXPayload(payload, d, null, "continuous")).toBe(payload); // not picked: as before
  });
});
