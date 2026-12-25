// F-1663, F-1664, F-1667: curves with no channel of their own on the plain path (the sheet's X column as Y, one column against two
// X columns, a function plot) are drawn through the overlay, each on its own column and its own X.
import { describe, expect, it } from "vitest";
import { figureChannelSelection } from "./originFigureSelection";
import { buildOverlayDataset, overlayCurveStyles } from "./originOverlayFigure";
import { needsOwnColumns, plotsXColumn } from "./originXAsY";
import type { Dataset, DataStruct, OriginCurve, OriginFigure } from "./types";

const book: Dataset = {
  id: "b", name: "Book1",
  data: {
    time: [10, 20, 30],
    values: [[1, 4], [2, 5], [3, 6]],
    labels: ["gee", "eye"], units: ["", ""],
    metadata: { origin_book: "Book1", x_column_name: "H", x_column_long: "aitch", origin_column_names: ["G", "I"], column_designations: { H: "X", G: "X", I: "Y" } },
  } as DataStruct,
};
const curve = (x: string, y: string, extra: Partial<OriginCurve> = {}): OriginCurve => ({ book: "Book1", x, y, xRecorded: true, ...extra }) as OriginCurve;
const fig = (...curves: OriginCurve[]): OriginFigure => ({
  name: "Graph1", layer: 1, x_from: 0, x_to: 9, x_log: false, y_from: 0, y_to: 9, y_log: false, n_curves: curves.length, annotations: [], curves,
}) as OriginFigure;

describe("plotsXColumn", () => {
  it("holds only for the sheet's X column against another column the record names", () => {
    expect(plotsXColumn(book, curve("G", "H"))).toBe(true);
    expect(plotsXColumn(book, curve("G", "H", { xRecorded: false }))).toBe(false);
    expect(plotsXColumn(book, curve("H", "H"))).toBe(false);
    expect(plotsXColumn(book, curve("H", "I"))).toBe(false);
  });
});

describe("needsOwnColumns", () => {
  it("is asked by an X column as Y, a column plotted twice and a function, not by a plain layer", () => {
    expect(needsOwnColumns([book], fig(curve("H", "G"), curve("H", "I")))).toBe(false);
    expect(needsOwnColumns([book], fig(curve("G", "H")))).toBe(true);
    expect(needsOwnColumns([book], fig(curve("H", "I"), curve("G", "I")))).toBe(true);
    expect(needsOwnColumns([book], fig({ book: "", x: "", y: "F1", function: { formula: "x", x: [0, 1], y: [0, 1] } } as OriginCurve))).toBe(true);
  });

  it("does not count a curve whose X did not import: it is not drawn at all", () => {
    expect(needsOwnColumns([book], fig(curve("Q", "I"), curve("G", "I")))).toBe(false);
  });
});

describe("the overlay of such a layer", () => {
  it("draws the X column as Y, with its own numbers", () => {
    const d = buildOverlayDataset(fig(curve("G", "H")), [book])!;
    expect(d.values.map((r) => r[0])).toEqual([10, 20, 30]);
    expect(d.time).toEqual([1, 2, 3]);
    expect(d.labels[0]).toContain("aitch");
  });

  it("marks no plotted column as X: the export pairs the columns after an X column with it (F-1672)", () => {
    const d = buildOverlayDataset(fig(curve("H", "G"), curve("G", "I")), [book])!;
    expect(Object.values(d.metadata!.column_designations as Record<string, string>)).toEqual(["Y", "Y"]);
  });

  it("draws a single point of a line as a mark on its own row, the line whole (F-1677)", () => {
    const f = fig(curve("H", "I", { style: "line", color: "#0000FF" }), curve("H", "I", { style: "scatter", symbol: "triangle", symbolSize: 18, rows: { from: 1, to: 1 } }));
    expect(needsOwnColumns([book], f)).toBe(true);
    const d = buildOverlayDataset(f, [book])!;
    expect(d.values.map((r) => r[0])).toEqual([4, 5, 6]);
    expect(d.values.map((r) => r[1])).toEqual([NaN, 5, NaN]); // a panel of a page reads no `rows`: only the point's own cell is there
    const plain = figureChannelSelection(f, book)!; // a thumbnail: the line keeps its look
    expect([plain.yKeys, plain.styles[1]?.color]).toEqual([[1], "#0000FF"]);
    const styles = overlayCurveStyles(d);
    expect(styles[0].rows).toBeUndefined();
    expect(styles[1].rows).toMatchObject({ from: 1, to: 1 });
  });

  it("draws one column against each of its two X columns", () => {
    const d = buildOverlayDataset(fig(curve("H", "I"), curve("G", "I", { color: "#FF0000" })), [book])!;
    const cells = [0, 1].map((ch) => d.values.map((r) => r[ch]).filter((v) => v != null && Number.isFinite(v)));
    expect(cells).toEqual([[4, 5, 6], [4, 5, 6]]);
    expect(overlayCurveStyles(d)[1]?.color).toBe("#FF0000");
  });

  it("titles the X axis by the curve a joined page names, not by every X on it", () => {
    const f = fig(curve("H", "I"), curve("G", "I"));
    expect(buildOverlayDataset(f, [book])!.metadata!.x_column_long).toBe("aitch / gee");
    expect(buildOverlayDataset({ ...f, x_title_curve: 1 }, [book])!.metadata!.x_column_long).toBe("gee");
  });

  it("draws a function beside a sheet curve, named by its formula's plot name", () => {
    const f = { book: "", x: "", y: "F1", color: "#00FF00", function: { formula: "2*x", x: [0, 1], y: [0, 2] } } as OriginCurve;
    const d = buildOverlayDataset(fig(curve("H", "I"), f), [book])!;
    expect(d.values.map((r) => r[1]).filter((v) => v != null && Number.isFinite(v))).toEqual([0, 2]);
    expect(overlayCurveStyles(d)[1]?.color).toBe("#00FF00");
  });
});
