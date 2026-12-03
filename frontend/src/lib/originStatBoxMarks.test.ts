import { describe, expect, it } from "vitest";
import { figureStatState } from "./originFigureSelection";
import { boxMarksSeed } from "./originStatMarks";
import type { Dataset, OriginFigure } from "./types";

// A box page's own outliers and mean marker as the Stat Stage's existing options (ledger F-601).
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
const page = (stat_box?: OriginFigure["stat_box"]): OriginFigure => ({
  name: "Graph1", x_from: 0.5, x_to: 2.5, x_log: false, y_from: 0, y_to: 10, y_log: false, n_curves: 2, annotations: [],
  curves: [{ book: "Book1", x: "A", y: "B", plotType: "box" }, { book: "Book1", x: "A", y: "C", plotType: "box" }],
  ...(stat_box ? { stat_box } : {}),
});

describe("boxMarksSeed", () => {
  it("hides the outliers Origin hides and shows the ones it shows", () => {
    expect(boxMarksSeed({ outliers: false })).toEqual({ box: { points: "none" } });
    expect(boxMarksSeed({ outliers: true })).toEqual({ box: { points: "outliers" } });
  });
  it("the mean marker is the mean summary with no bars", () => {
    expect(boxMarksSeed({ mean: true })).toEqual({ box: { summary: "mean", errorBars: "none" } });
    expect(boxMarksSeed({ outliers: false, mean: true })).toEqual({ box: { points: "none", summary: "mean", errorBars: "none" } });
  });
  it("seeds nothing it has not proven, and never the whisker or quantile rule", () => {
    expect(boxMarksSeed(undefined)).toBeUndefined();
    expect(boxMarksSeed({})).toBeUndefined();
    expect(boxMarksSeed({ whisker: 4, box_range: 2, whisker_coeff: 1, quantile: "default", box_type: 2 })).toBeUndefined();
  });
});

describe("a box page's Stat Stage state", () => {
  it("carries the page's marks for the box mode through the page apply", () => {
    const got = figureStatState(page({ outliers: false, mean: true }), book);
    expect(got.statMode).toBe(true);
    expect(got.statMarks).toEqual({ box: { points: "none", summary: "mean", errorBars: "none" } });
  });
  it("a page without proven settings leaves the stage's marks alone", () => {
    expect(figureStatState(page(), book)).not.toHaveProperty("statMarks");
  });
  it("only a box page takes them", () => {
    const violin = { ...page({ outliers: false }), curves: page().curves?.map((c) => ({ ...c, plotType: "violin" as const })) };
    expect(figureStatState(violin, book)).not.toHaveProperty("statMarks");
  });
});
