// F-1676: a vector curve on an overlay keeps its arrows: the end columns ride along, hidden, and the style names them.
import { describe, expect, it } from "vitest";
import { buildOverlayDataset, overlayCurveStyles, overlayErrorState } from "./originOverlayFigure";
import type { Dataset, DataStruct, OriginCurve, OriginFigure } from "./types";

const book = (id: string): Dataset => ({
  id, name: id,
  data: {
    time: [0, 1], values: [[1, 5, 6], [2, 7, 8]], labels: ["b", "c", "d"], units: ["", "", ""],
    metadata: { origin_book: id, x_column_name: "A", origin_column_names: ["B", "C", "D"], column_designations: { A: "X", B: "Y", C: "X", D: "Y" } },
  } as DataStruct,
});
const curve = (b: string, y: string, extra: Partial<OriginCurve> = {}): OriginCurve => ({ book: b, x: "A", y, xRecorded: true, ...extra }) as OriginCurve;
const fig = (...curves: OriginCurve[]): OriginFigure => ({
  name: "Graph1", layer: 1, x_from: 0, x_to: 9, x_log: false, y_from: 0, y_to: 9, y_log: false, n_curves: curves.length, annotations: [], curves,
}) as OriginFigure;

describe("a vector curve on an overlay", () => {
  it("draws arrows over its own end columns, which are no curves of their own", () => {
    const ds = buildOverlayDataset(fig(curve("P", "B"), curve("Q", "B", { vector: { x2: "C", y2: "D" }, lineWidth: 0.5 })), [book("P"), book("Q")])!;
    expect(ds.labels).toHaveLength(4);
    expect(overlayCurveStyles(ds)[1].vectors).toEqual({ form: "xyxy", x2: 2, y2: 3, width: 0.5 });
    expect(overlayErrorState(ds).errorColumns).toEqual([2, 3]);
    // the ends stand on the rows of the arrow's tail
    expect(ds.values.slice(2)).toEqual([[NaN, 1, 5, 6], [NaN, 2, 7, 8]]);
  });

  it("guesses no arrow when an end column is not there", () => {
    const ds = buildOverlayDataset(fig(curve("P", "B"), curve("Q", "B", { vector: { x2: "C", y2: "Z" } })), [book("P"), book("Q")])!;
    expect(ds.labels).toHaveLength(2);
    expect(overlayCurveStyles(ds)[1]?.vectors).toBeUndefined();
  });
});
