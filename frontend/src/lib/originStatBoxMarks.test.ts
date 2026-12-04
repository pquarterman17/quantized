import { describe, expect, it } from "vitest";
import { figureStatState } from "./originFigureSelection";
import { boxMarksSeed, violinInnerSeed } from "./originStatMarks";
import type { Dataset, OriginFigure } from "./types";

// A box layer's own outliers and mean marker, and a violin layer's inner box and mean, as the Stat Stage's existing options (F-604).
const book: Dataset = {
  id: "b1",
  name: "Book1",
  data: {
    time: [0, 1, 2],
    values: [[1, 4], [2, 5], [3, 6]],
    labels: ["Height", "Width"],
    units: ["", ""],
    metadata: { origin_book: "Book1", origin_column_names: ["B", "C"], x_column_name: "A" },
  },
};
type Box = NonNullable<OriginFigure["stat_box"]>;
const box = (over: Partial<Box> = {}): Box => ({ whisker: 6, box_range: 2, whisker_coeff: 1.5, outliers: true, box_type: 0, box_style: 1, mean: false, ...over });
const page = (kind: "box" | "violin", stat_box?: Box): OriginFigure => ({
  name: "Graph1", x_from: 0.5, x_to: 2.5, x_log: false, y_from: 0, y_to: 10, y_log: false, n_curves: 2, annotations: [],
  curves: [{ book: "Book1", x: "A", y: "B", plotType: kind }, { book: "Book1", x: "A", y: "C", plotType: kind }],
  ...(stat_box ? { stat_box } : {}),
});

describe("boxMarksSeed", () => {
  it("hides the outliers Origin hides and shows the ones it shows", () => {
    expect(boxMarksSeed(box({ outliers: false }))).toEqual({ box: { points: "none" } });
    expect(boxMarksSeed(box({ outliers: true }))).toEqual({ box: { points: "outliers" } });
  });
  it("hidden outliers are seeded only under Origin's own 1.5 x IQR whiskers: another rule keeps the extremes drawn", () => {
    for (const w of [{ whisker: 7 }, { whisker: 4 }, { whisker: 5 }, { whisker: 1 }, { whisker: 6, whisker_coeff: 3 }]) {
      expect(boxMarksSeed(box({ outliers: false, ...w }))).toEqual({ box: { points: "outliers" } });
    }
    expect(boxMarksSeed(box({ outliers: false, whisker: 6, whisker_coeff: 1.5 }))).toEqual({ box: { points: "none" } });
  });
  it("the mean marker is the mean summary with no bars", () => {
    expect(boxMarksSeed(box({ mean: true }))).toEqual({ box: { points: "outliers", summary: "mean", errorBars: "none" } });
  });
  it("seeds nothing without a read, and never the whisker or quantile rule", () => {
    expect(boxMarksSeed(undefined)).toBeUndefined();
    const m = boxMarksSeed(box({ whisker: 4, whisker_coeff: 1, quantile: "default", box_type: 2 }));
    expect(Object.keys(m?.box ?? {})).toEqual(["points"]);
  });
});

describe("violinInnerSeed", () => {
  it("a drawn inner box is the median and quartile lines, none is none, the mean marker is violinMean", () => {
    expect(violinInnerSeed(box({ box_style: 1, mean: true }))).toEqual({ violinMarks: "both", violinMean: true });
    expect(violinInnerSeed(box({ box_style: 0 }))).toEqual({ violinMarks: "none", violinMean: false });
    expect(violinInnerSeed(undefined)).toEqual({});
  });
});

describe("a box or violin layer's Stat Stage state", () => {
  it("carries the page's marks for the box mode through the page apply", () => {
    const got = figureStatState(page("box", box({ outliers: false, mean: true })), book);
    expect(got.statMode).toBe(true);
    expect(got.statMarks).toEqual({ box: { points: "none", summary: "mean", errorBars: "none" } });
  });
  it("a layer without a read leaves the stage's marks alone", () => {
    expect(figureStatState(page("box"), book)).not.toHaveProperty("statMarks");
  });
  it("a violin takes its inner box and mean as picks, never statMarks", () => {
    const got = figureStatState(page("violin", box({ mean: true })), book);
    expect(got.statPicks).toMatchObject({ mode: "violin", violinMarks: "both", violinMean: true });
    expect(got).not.toHaveProperty("statMarks");
  });
});
