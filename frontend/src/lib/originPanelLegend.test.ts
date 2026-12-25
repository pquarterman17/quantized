// The rows of a panel's legend stand in the order Origin's legend text lists them (F-872), on the stage and on the page export: a page of
// panels used to keep the drawing order (42PO, Graph2).
import { describe, expect, it } from "vitest";

import { spatialCellStyling } from "./multipanel";
import { originLegendFrameXY } from "./originLegendState";
import type { OriginFigureEntry } from "./originFigures";
import { resolveSpatialPanels } from "./originSpatialPanels";
import { buildSpatialPageRequest } from "./spatialPageExport";
import type { Dataset, OriginFigure } from "./types";

const ds = {
  id: "d1", name: "Book1", stem: "p",
  data: { time: [1, 2, 3], values: [[1, 2, 3, 4], [2, 3, 4, 5], [3, 4, 5, 6]], labels: ["B", "C", "D", "E"], units: ["", "", "", ""], metadata: { origin_book: "Book1", x_column_name: "A", origin_column_names: ["B", "C", "D", "E"] } },
} as unknown as Dataset;
const curve = (y: string) => ({ book: "Book1", x: "A", y, style: "line" });
const layer = (n: number, left: number, more: Partial<OriginFigure>): OriginFigureEntry => ({
  id: `f${n}`, stem: "p", datasetId: "d1", siblingIds: ["d1"],
  figure: {
    name: "G", layer: n, frame: { left, top: 100, right: left + 400, bottom: 500 }, page: { width: 1100, height: 600 },
    x_from: 0, x_to: 4, y_from: 0, y_to: 10 * n, x_log: false, y_log: false, x_title: "t", y_title: "s", annotations: [], legend_labels: ["two", "one", "three"],
    curves: [curve("B"), curve("C"), curve("D")], n_curves: 3, ...more,
  } as unknown as OriginFigure,
});
const panelsOf = (first: Partial<OriginFigure>) => resolveSpatialPanels([layer(1, 100, first), layer(2, 600, {})], [ds])!.panels;

describe("the row order of a panel's legend", () => {
  it("follows the legend's text on the stage and in the page export", () => {
    const panels = panelsOf({ legend_order: [1, 0, 2] });
    expect(panels[0].legendOrder).toEqual([1, 0, 2]);
    expect(spatialCellStyling(panels[0], false).legendEntries.map((e) => e.displayIndex)).toEqual([1, 0, 2]);
    const spec = buildSpatialPageRequest(panels, new Map([["d1", ds.data]]), { width: 11, height: 6, unit: "in" } as never)!;
    expect(spec.panels.map((p) => (p.figure?.text_fonts?.legend as { rows?: number[] }).rows)).toEqual([[1, 0, 2], undefined]);
  });
  it("follows it where the panel's curves have their own X columns (one overlay sheet for the layer)", () => {
    const over = (columns: number) => ({ ...ds, id: "o1", data: { ...ds.data, values: ds.data.values.map((v) => v.slice(0, columns)), labels: ds.data.labels.slice(0, columns), metadata: { origin_overlay: true } } }) as unknown as Dataset;
    const open = (columns: number) => resolveSpatialPanels([{ ...layer(1, 100, { legend_order: [1, 0, 2] }), datasetId: "o1" }, layer(2, 600, {})], [ds, over(columns)])!.panels[0];
    expect(open(3).legendOrder).toEqual([1, 0, 2]);
    expect(open(4).legendOrder).toBeUndefined(); // a column more than the layer has curves: which is which is not proven
  });
  it("is the drawing order when the text states none", () => {
    const [p] = panelsOf({});
    expect(p.legendOrder).toBeUndefined();
    expect(spatialCellStyling(p, false).legendEntries.map((e) => e.displayIndex)).toEqual([0, 1, 2]);
  });
});

describe("a legend in the corner of its frame (F-1615)", () => {
  const at = (x: number, y: number) => originLegendFrameXY({ legend_pos: { x, y }, x_from: 0, x_to: 100, x_log: false, y_from: 0, y_to: 100, y_log: false });
  it("stands on the edge it is stored a rounding outside of, and nowhere else is guessed", () => {
    expect(at(-0.5, 101)).toEqual([0, 0]);
    expect(at(40, 101)).toEqual([0.4, 0]);
    expect(at(-3, 50)).toBeNull();
    expect(at(101, 50)).toBeNull();
  });
  it("gives a panel the place Origin's page has", () => {
    expect(panelsOf({ legend_pos: { x: -0.02, y: 10.05 } } as Partial<OriginFigure>)[0].legendFrameXY).toEqual([0, 0]);
  });
});
