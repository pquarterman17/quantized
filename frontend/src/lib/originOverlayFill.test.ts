// A band between plots of two books rides the overlay as `fill: {vs, above, below}` (F-1380).

import { describe, expect, it } from "vitest";

import { buildOverlayDataset, overlayCurveStyles } from "./originOverlayFigure";
import type { Dataset, OriginCurve, OriginFigure } from "./types";

const FB = { above: "#BFD1DD", below: "#BFD1DD", alpha: 1, offset: 0 };
const figure = (curves: OriginCurve[], extra: Partial<OriginFigure> = {}): OriginFigure => ({
  name: "Figure", x_from: 0, x_to: 4, x_log: false, y_from: 0, y_to: 4, y_log: false, n_curves: curves.length, annotations: [], curves, ...extra,
});
const book = (id: string, name: string, ys: number[][]): Dataset => ({
  id, name: `P:${name}`,
  data: {
    time: [0, 4], values: [[ys[0][0], ys[1]?.[0] ?? 0], [ys[0][1], ys[1]?.[1] ?? 0]],
    labels: ["B", "C"], units: ["", ""],
    metadata: { origin_book: name, x_column_name: "A", origin_column_names: ["B", "C"], source_format: "origin-opj" },
  },
});
const upper = book("d1", "Book1", [[3, 3]]);
const lower = book("d2", "Book2", [[1, 1]]);
const cell = (extra: Partial<OriginFigure> = {}, first: Partial<OriginCurve> = {}): OriginFigure =>
  figure([{ book: "Book1", x: "A", y: "B", fillBetween: FB, ...first }, { book: "Book2", x: "A", y: "B" }], extra);

describe("a band between plots of two books", () => {
  it("names the partner by its overlay column, with the opacity in the colour", () => {
    const data = buildOverlayDataset(cell(), [upper, lower]);
    expect(overlayCurveStyles(data)[0]?.fill).toEqual({ vs: 1, above: "#BFD1DDff", below: "#BFD1DDff" });
    expect(overlayCurveStyles(data)[1]?.fill).toBeUndefined(); // the partner itself carries no fill
  });

  it("changes no data: each curve keeps its own block, NaN elsewhere", () => {
    const data = buildOverlayDataset(cell(), [upper, lower])!;
    expect(data.time).toEqual([0, 4, 0, 4]);
    expect(data.values.map((r) => r[0])).toEqual([3, 3, NaN, NaN]);
    expect(data.values.map((r) => r[1])).toEqual([NaN, NaN, 1, 1]);
  });

  it("is a column of the next plot, `offset` places later when the file says so", () => {
    const three = figure([
      { book: "Book1", x: "A", y: "B", fillBetween: { ...FB, offset: 2 } },
      { book: "Book2", x: "A", y: "B" },
      { book: "Book3", x: "A", y: "B" },
    ]);
    const data = buildOverlayDataset(three, [upper, lower, book("d3", "Book3", [[2, 2]])]);
    expect(overlayCurveStyles(data)[0]?.fill).toMatchObject({ vs: 2 });
  });

  it("draws nothing for a target past the last plot, a left-out curve or a filtered row", () => {
    const last = figure([{ book: "Book1", x: "A", y: "B" }, { book: "Book2", x: "A", y: "B", fillBetween: FB }]);
    expect(overlayCurveStyles(buildOverlayDataset(last, [upper, lower]))[1]?.fill).toBeUndefined();
    expect(overlayCurveStyles(buildOverlayDataset(cell({ curve_sheet_omitted: [{ reason: "x" }] } as unknown as Partial<OriginFigure>), [upper, lower]))[0]?.fill).toBeUndefined();
    expect(overlayCurveStyles(buildOverlayDataset(cell({}, { rowFilter: { column: "B", op: ">", value: 0, inclusive: true } }), [upper, lower]))[0]?.fill).toBeUndefined();
  });

  it("leaves a band against a plot of its own book alone on a page of several books (XPS_in_situ)", () => {
    const xps = figure([
      { book: "Book1", x: "A", y: "B", fillBetween: FB },
      { book: "Book1", x: "A", y: "C" },
      { book: "Book2", x: "A", y: "B" },
    ]);
    const data = buildOverlayDataset(xps, [book("d1", "Book1", [[3, 3], [1, 1]]), lower]);
    expect(overlayCurveStyles(data)[0]?.fill).toBeUndefined();
  });
});
