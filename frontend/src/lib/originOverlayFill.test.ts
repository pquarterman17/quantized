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

  it("fills to a plot of its own book on a page of several books, the named partner even when it sits before the band (XPS_in_situ, F-1430)", () => {
    // per book: measured B, peak C, background E (once in the curve list, three times in Origin's plot list), peak D, envelope F
    const bk = (id: string, name: string): Dataset => ({
      id, name: `P:${name}`,
      data: {
        time: [0, 4], values: [[1, 2, 3, 4, 5], [1, 2, 3, 4, 5]], labels: ["B", "C", "E", "D", "F"], units: ["", "", "", "", ""],
        metadata: { origin_book: name, x_column_name: "A", origin_column_names: ["B", "C", "E", "D", "F"], source_format: "origin-opj" },
      },
    });
    const per = (name: string): OriginCurve[] => [
      { book: name, x: "A", y: "B" },
      { book: name, x: "A", y: "C", fillBetween: FB },
      { book: name, x: "A", y: "E" },
      { book: name, x: "A", y: "D", fillBetween: { ...FB, partner: { book: name, y: "E" } } },
      { book: name, x: "A", y: "F" },
    ];
    const xps = figure([...per("Book1"), ...per("Book2")]);
    const data = buildOverlayDataset(xps, [bk("d1", "Book1"), bk("d2", "Book2")]);
    const styles = overlayCurveStyles(data);
    expect(styles[1]?.fill).toMatchObject({ vs: 2 }); // C against the next plot, E
    expect(styles[3]?.fill).toMatchObject({ vs: 2 }); // D against E, which comes BEFORE it, not the envelope
    expect(styles[8]?.fill).toMatchObject({ vs: 7 }); // the second book's own E
  });
});
