import { describe, expect, it } from "vitest";
import { figureChannelSelection } from "./originFigureSelection";
import type { Dataset, OriginFigure } from "./types";

// A proven XYXY vector plot (io/origin_project/opju_float_vector `_as_vector_curve`, plan item 55) arrives as `OriginCurve.vector`: the
// end columns of the curve's own sheet. The apply makes it a curve of arrows over those channels; a column the dataset does not hold
// leaves the curve as the plain line it would have been.

const figure = (curves: OriginFigure["curves"]): OriginFigure => ({
  name: "Graph1", x_from: 0, x_to: 3, x_log: false, y_from: 0, y_to: 10, y_log: false, n_curves: curves?.length ?? 0, annotations: [], curves,
});
const book = (letters: string[]): Dataset => ({
  id: "d1", name: "Book1",
  data: {
    time: [0, 1, 2], values: [[1, 2, 3, 4], [2, 3, 4, 5], [3, 4, 5, 6]].map((r) => r.slice(0, letters.length)),
    labels: letters, units: letters.map(() => ""),
    metadata: { origin_book: "Book1", x_column_name: "A", origin_column_names: letters },
  },
});

describe("an imported XYXY vector plot", () => {
  it("is a vectors style over the channels of its end columns, with the record's width and open head", () => {
    const sel = figureChannelSelection(figure([{ book: "Book1", x: "A", y: "B", lineWidth: 2, vector: { x2: "C", y2: "D", open: true } }]), book(["B", "C", "D"]));
    expect(sel!.yKeys).toEqual([0]);
    expect(sel!.styles[0]?.vectors).toEqual({ form: "xyxy", x2: 1, y2: 2, open: true, width: 2 });
  });
  it("stays a plain curve when an end column is not in the dataset", () => {
    const sel = figureChannelSelection(figure([{ book: "Book1", x: "A", y: "B", vector: { x2: "C", y2: "Z" } }]), book(["B", "C", "D"]));
    expect(sel!.styles[0]?.vectors).toBeUndefined();
  });
});
