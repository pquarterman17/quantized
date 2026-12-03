// F-550 to F-552: cells Origin masks in SOME columns only are not drawn on an imported page; the worksheet keeps them.

import { describe, expect, it } from "vitest";

import { buildOverlayDataset } from "./originOverlayFigure";
import { hasMaskedCells, maskedRows } from "./originOverlayMask";
import { dropGapRows } from "./api/finitePairs";
import { selectedFitData } from "./fitselection";
import { sliceRowSidecars } from "./rowSidecars";
import type { Dataset, OriginFigure } from "./types";

const figure = (curves: NonNullable<OriginFigure["curves"]>): OriginFigure => ({
  name: "Graph2", x_from: -1, x_to: 1, x_log: false, y_from: 0, y_to: 30, y_log: false,
  n_curves: curves.length, annotations: [], curves,
});

// A Mott-Schottky-like book: X column A; Y columns B and C; B and C masked on rows 0-1 and 2 of 6.
const BLANK = "";
const book = (extra: Record<string, unknown> = {}): Dataset => ({
  id: "b1",
  name: "Book1",
  data: {
    time: [-0.3, -0.2, -0.1, 0, 0.1, 0.2],
    values: [[10, 20], [11, 21], [12, 22], [13, 23], [14, 24], [15, 25]],
    labels: ["B", "C"],
    units: ["", ""],
    metadata: {
      origin_book: "Book1", x_column_name: "A", origin_column_names: ["B", "C"],
      origin_masked_cells: { B: [10, 11], C: [BLANK, BLANK, 22] },
      ...extra,
    },
  },
});
const curves = (...ys: string[]) => ys.map((y) => ({ book: "Book1", x: "A", y }));
const column = (o: { values: number[][] }, c: number) => o.values.map((r) => r[c]);

describe("masked cells on a page", () => {
  it("blank only the masked Y cells of the curve's own column, and keep the worksheet", () => {
    const b = book();
    const before = JSON.stringify(b);
    const o = buildOverlayDataset(figure(curves("B", "C")), [b]);
    expect(o).not.toBeNull();
    expect(column(o!, 0)).toEqual([NaN, NaN, 12, 13, 14, 15]);
    expect(column(o!, 1)).toEqual([20, 21, NaN, 23, 24, 25]);
    expect(o!.time).toEqual(b.data.time); // X cells are never blanked
    expect(JSON.stringify(b)).toBe(before); // the book keeps every value, nothing is excluded
    expect(b.excludedRows).toBeUndefined();
    expect(o!.metadata.origin_masked_hidden).toEqual({ B: 2, C: 1 });
  });

  it("builds an overlay for one curve on one X, which would otherwise draw straight from the sheet", () => {
    const o = buildOverlayDataset(figure(curves("B")), [book()]);
    expect(o).not.toBeNull();
    expect(column(o!, 0).slice(0, 3)).toEqual([NaN, NaN, 12]);
    expect(buildOverlayDataset(figure(curves("B")), [book({ origin_masked_cells: undefined })])).toBeNull();
  });

  it("leaves an unmasked curve alone", () => {
    const b = book({ origin_masked_cells: { B: [10, 11] } });
    const o = buildOverlayDataset(figure(curves("B", "C")), [b]);
    expect(column(o!, 1)).toEqual([20, 21, 22, 23, 24, 25]);
  });

  it("follows the rows through a sort, an insert and a delete", () => {
    const b = book();
    const order = [5, 4, 3, 2, 1, 0]; // a reversal
    const sorted: Dataset = {
      ...b,
      data: {
        ...b.data,
        time: order.map((r) => b.data.time[r]),
        values: order.map((r) => b.data.values[r]),
        metadata: sliceRowSidecars(b.data.metadata as Record<string, unknown>, order),
      },
    };
    const o = buildOverlayDataset(figure(curves("B")), [sorted]);
    expect(column(o!, 0)).toEqual([15, 14, 13, 12, NaN, NaN]);
    const kept = [0, 2, 3]; // rows 1, 4 and 5 deleted
    const cut = sliceRowSidecars(b.data.metadata as Record<string, unknown>, kept);
    expect((cut.origin_masked_cells as Record<string, unknown[]>).B).toEqual([10]);
  });

  it("counts a mask only while its cell holds the recorded value", () => {
    const b = book();
    const shifted: Dataset = { ...b, data: { ...b.data, values: [[99, 20], ...b.data.values.slice(0, 5)] } };
    expect(maskedRows(shifted, 0)).toEqual([]); // rows moved by an editor that did not move the mask: no mask, never a wrong one
    const edited: Dataset = { ...b, data: { ...b.data, values: b.data.values.map((r, i) => (i === 1 ? [11.5, r[1]] : r)) } };
    expect(maskedRows(edited, 0)).toEqual([0]);
    expect(maskedRows(b, 0)).toEqual([0, 1]);
    expect(hasMaskedCells([])).toBe(false);
  });

  it("does not apply a mask on the X column or to a column named twice", () => {
    const x = book({ origin_masked_cells: { A: [-0.3] } });
    const o = buildOverlayDataset(figure(curves("B")), [x]);
    expect(o).toBeNull();
    const twice = book({ origin_column_names: ["B", "B"] });
    expect(maskedRows(twice, 0)).toEqual([]);
  });

  it("composes with the plot range", () => {
    const o = buildOverlayDataset(figure(curves("B", "C")), [book()], undefined, true, undefined, { from: 1, to: 4 });
    expect(column(o!, 0)).toEqual([NaN, NaN, 12, 13, 14, NaN]);
    expect(column(o!, 1)).toEqual([NaN, 21, NaN, 23, 24, NaN]);
  });

  it("composes with a worksheet filter: the mask follows the kept rows", () => {
    const filtered = book({ origin_worksheet_filter: { column: "time", column_short: "A", op: ">", value: -0.25, inclusive: false } });
    const o = buildOverlayDataset(
      figure([{ book: "Book1", x: "A", y: "B", rowFilter: { column: "A", op: ">", value: -0.25, inclusive: false } }]),
      [filtered],
    );
    // rows 1..5 are kept; B is masked on stored rows 0 and 1, so the kept row 1 (new row 0) is blank
    expect(column(o!, 0)).toEqual([NaN, 12, 13, 14, 15]);
  });

  it("keeps the masked points out of a fit started on the page (it reads the overlay, not the sheet)", () => {
    const o = buildOverlayDataset(figure(curves("B", "C")), [book()])!;
    const page: Dataset = { id: "ov", name: "page", data: o };
    // the fit request drops every pair with a non-finite coordinate (lib/api/finitePairs)
    const fit = selectedFitData(page, null, [0], null)!;
    const sent = dropGapRows(fit.x, fit.y);
    expect(sent.y).toEqual([12, 13, 14, 15]); // B is masked on rows 0 and 1
    expect(sent.x).toEqual([-0.1, 0, 0.1, 0.2]);
    const other = selectedFitData(page, null, [1], null)!;
    expect(dropGapRows(other.x, other.y).y).toEqual([20, 21, 23, 24, 25]); // C is masked on row 2 only
  });
});
