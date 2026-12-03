// F-501: a curve the page's legend text does not name gets an EMPTY caption (no legend row, the curve stays plotted), through
// both ways an Origin page opens: one book (`figureChannelSelection`) and several (the overlay).
import { describe, expect, it } from "vitest";

import { figureChannelSelection } from "./originFigureSelection";
import { buildOverlayDataset, overlayCurveLabels } from "./originOverlayFigure";
import type { Dataset, OriginFigure } from "./types";

const book = (id: string, name: string): Dataset => ({
  id,
  name,
  data: {
    time: [0, 1],
    values: [[1, 2, 3], [4, 5, 6]],
    labels: ["B", "C", "D"],
    units: ["", "", ""],
    metadata: { origin_book: name, x_column_name: "A", origin_column_names: ["B", "C", "D"] },
  },
});

const fig = (extra: Partial<OriginFigure>, books = ["Book1", "Book1", "Book1"]): OriginFigure => ({
  name: "G", x_from: 0, x_to: 1, x_log: false, y_from: 0, y_to: 1, y_log: false, n_curves: 3, annotations: [],
  curves: books.map((b, i) => ({ book: b, x: "A", y: ["B", "C", "D"][i]! })),
  legend_labels: ["first", "second"], ...extra,
});

describe("curves the legend text does not name", () => {
  it("one book: the unlisted curve's channel gets an empty caption, the others keep theirs", () => {
    const sel = figureChannelSelection(fig({ legend_unlisted: [2] }), book("d1", "Book1"));
    expect(sel?.yKeys).toEqual([0, 1, 2]); // all three stay plotted
    expect(sel?.labels).toEqual({ 0: "first", 1: "second", 2: "" });
  });

  it("without the field nothing changes", () => {
    const sel = figureChannelSelection(fig({}), book("d1", "Book1"));
    expect(sel?.labels[2]).not.toBe("");
  });

  it("the overlay (several books): same, and the empty caption survives the metadata read-back", () => {
    const f = fig({ legend_unlisted: [1] }, ["Book1", "Book2", "Book1"]);
    const out = buildOverlayDataset(f, [book("d1", "Book1"), book("d2", "Book2")]);
    expect(out).not.toBeNull();
    const labels = overlayCurveLabels(out);
    expect(labels[1]).toBe("");
    expect(labels[0]).toBe("first");
  });

  it("an overlay without the field never reports an empty caption", () => {
    const f = fig({ legend_labels: [] }, ["Book1", "Book2", "Book1"]);
    const labels = overlayCurveLabels(buildOverlayDataset(f, [book("d1", "Book1"), book("d2", "Book2")]));
    expect(Object.values(labels).includes("")).toBe(false);
  });
});
