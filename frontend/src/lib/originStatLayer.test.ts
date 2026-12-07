// F-560 / F-561: a violin layer of a multi-layer page, and the text-X grouping of a one-column box page.
import { describe, expect, it } from "vitest";

import { figureStatState } from "./originFigureSelection";
import { statLayerPicks } from "./originStatLayer";
import { resolveFigurePanels } from "./originSpatialPanels";
import { textXGroupChannel } from "./originStatGroup";
import type { OriginFigureEntry } from "./originFigures";
import type { Dataset, OriginCurve, OriginFigure } from "./types";

const cells = ["0-10 cm", "0-10 cm", "10-30 cm", "10-30 cm", ">30 cm"];
function book(over: Record<string, unknown> = {}): Dataset {
  return {
    id: "b1", name: "Book1",
    data: {
      time: [1, 2, 3, 4, 5], values: [[0.8, 3], [0.9, 4], [0.7, 5], [0.6, 6], [0.5, 7]], labels: ["B", "C"], units: ["", ""],
      metadata: {
        origin_book: "Book1", origin_column_names: ["B", "C"], x_column_name: "",
        column_designations: { A: "X", B: "Y", C: "Y" }, origin_text_columns: { A: cells }, ...over,
      },
    },
  };
}
const curve = (y: string, plotType: OriginCurve["plotType"] = "violin"): OriginCurve => ({ book: "Book1", x: "", y, plotType });
const fig = (extra: Partial<OriginFigure> = {}): OriginFigure => ({
  name: "G", layer: 1, curves: [], n_curves: 0, x_from: 0.5, x_to: 3.5, y_from: 0.2, y_to: 1.1, x_log: false, y_log: false,
  annotations: [], ...extra,
} as OriginFigure);

describe("a one-column box page groups by the text column designated X (F-561)", () => {
  it("finds the appended text channel of the designated X", () => {
    expect(textXGroupChannel([curve("B")], book())).toBe(2);
  });
  it("sets it as the group of the page's picks, labelled for a reload", () => {
    const st = figureStatState(fig({ curves: [curve("B")] }), book());
    expect(st.statPicks?.cols?.group).toEqual([2, "A"]);
    expect(st.statPicks?.cols?.value).toEqual([0, "B"]);
  });
  it.each([
    ["several plotted columns", [curve("B"), curve("C")], book()],
    ["a numeric X", [curve("B")], book({ x_column_name: "A" })],
    ["a single category", [curve("B")], book({ origin_text_columns: { A: ["x", "x", "x", "x", "x"] } })],
    ["no designated text X", [curve("B")], book({ column_designations: { B: "Y" } })],
  ])("does not group: %s", (_why, curves, ds) => {
    expect(textXGroupChannel(curves, ds)).toBeNull();
    expect(figureStatState(fig({ curves }), ds).statPicks?.cols?.group ?? null).toBeNull();
  });
});

describe("statLayerPicks (F-560)", () => {
  const layer = fig({ stat_layer: { kind: "violin", book: "Book1", ys: ["C"] } });
  it("reads the picks the full-page view reads for the same layer", () => {
    const picks = statLayerPicks(layer, book());
    const full = figureStatState(fig({ curves: [curve("C")] }), book()).statPicks;
    expect(picks).toEqual(full);
    expect(picks?.mode).toBe("violin");
  });
  it("reads nothing for a layer without the mark, or another book", () => {
    expect(statLayerPicks(fig(), book())).toBeNull();
    expect(statLayerPicks(layer, book({ origin_book: "Other" }))).toBeNull();
    expect(statLayerPicks(layer, undefined)).toBeNull();
  });
});

describe("a page's panels (F-560)", () => {
  const entry = (id: string, f: OriginFigure): OriginFigureEntry => ({ id, stem: "s", figure: f, datasetId: "b1", siblingIds: ["b1"] });
  const omitted = [{ book: "Book1", x: "", y: "B", recorded: "Book1", reason: "stat_layer_in_multi_layer_page" }];
  it("a violin layer is a stat panel, a pie layer an empty cell that says why", () => {
    const pie = fig({ layer: 1, curve_sheet_omitted: [{ book: "Book1", x: "A", y: "B", recorded: "Book1@2", reason: "plot_type_not_drawn" }] });
    const v = fig({ layer: 2, stat_layer: { kind: "violin", book: "Book1", ys: ["B"] }, curve_sheet_omitted: omitted });
    const panels = resolveFigurePanels([entry("p", pie), entry("v", v)], [book()]);
    expect(panels).not.toBeNull();
    expect(panels![0].stat).toBeUndefined();
    expect(panels![0].emptyNote).toMatch(/^Left out of this page: .*plot type not rebuilt/);
    expect(panels![1].stat?.picks.mode).toBe("violin");
    expect(panels![1].emptyNote).toBeUndefined();
  });
  it("a page of violin layers only still opens", () => {
    const v = (layer: number, y: string) => entry(`v${layer}`, fig({ layer, stat_layer: { kind: "violin", book: "Book1", ys: [y] }, curve_sheet_omitted: omitted }));
    expect(resolveFigurePanels([v(1, "B"), v(2, "C")], [book()])?.map((p) => !!p.stat)).toEqual([true, true]);
  });
});
