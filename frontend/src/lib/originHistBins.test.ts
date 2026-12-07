import { describe, expect, it } from "vitest";
import { figureStatState } from "./originFigureSelection";
import type { Dataset, OriginFigure } from "./types";

// A one-layer histogram page carries Origin's own bins (`hist_bins`, F-805): the Stat Stage opens with fixed bins.
const book: Dataset = {
  id: "b1",
  name: "Book1",
  data: { time: [8, 9, 20], values: [[1], [2], [3]], labels: ["B"], units: [""], metadata: { origin_book: "Book1", origin_column_names: ["B"], x_column_name: "A" } },
};
const page = (extra: Partial<OriginFigure> = {}): OriginFigure => ({
  name: "Graph2", x_from: 0, x_to: 100, x_log: false, y_from: 0, y_to: 90, y_log: false, n_curves: 1, annotations: [],
  curves: [{ book: "Book1", x: "", y: "A", plotType: "histogram" }], ...extra,
});

describe("a histogram page's own bins", () => {
  it("opens with fixed bins of Origin's width, begin and end", () => {
    const got = figureStatState(page({ hist_bins: { begin: 0, end: 100, width: 4 } }), book);
    expect(got.statPicks?.mode).toBe("histogram");
    expect(got.statPicks?.dist2Extra).toMatchObject({ histFixed: { width: 4, begin: 0, end: 100 } });
  });
  it("without the bins the stage keeps its own rule", () => {
    expect(figureStatState(page(), book).statPicks?.dist2Extra?.histFixed).toBeUndefined();
  });
});
