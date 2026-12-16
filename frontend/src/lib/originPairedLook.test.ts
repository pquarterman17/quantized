// F-1236: an Origin dots-plus-a-line-per-row page as the paired plot's own look (markers, line, key, hidden X labels), and a paired
// page's columns as the stage's picks (the second column `histCols`, the later ones `pairedMore`).
import { describe, expect, it } from "vitest";

import { figureStatState } from "./originFigureSelection";
import { pairedImportLook } from "./originPairedLook";
import { cleanPairedLook, pairedImportWire } from "./statPairedLook";
import { cleanDist2Extra } from "./statDist2Extra";
import type { Dataset, OriginCurve, OriginFigure } from "./types";

const curve = (y: string, color: string, extra: Partial<OriginCurve> = {}): OriginCurve =>
  ({ book: "Book306", x: "", y, plotType: "paired", symbol: "square", symbolSize: 8, color, ...extra } as OriginCurve);
const curves = [curve("C", "#515151"), curve("D", "#F14040"), curve("E", "#1A6FDF")];
const fig = (extra: Partial<OriginFigure> = {}): OriginFigure => ({
  name: "Graph1", layer: 1, curves, n_curves: 0, x_from: 0.5, x_to: 3.5, y_from: -0.02, y_to: 0.2, x_log: false, y_log: false, annotations: [],
  pair_line: { width: 1, color: "#000000" }, frame: { left: 1152, top: 572, right: 5539, bottom: 4106 }, page: { width: 6432, height: 4923, resx: 600, resy: 600 },
  tick_labels_hidden: ["x"], ...extra,
} as unknown as OriginFigure);

const FRAME_PT = ((5539 - 1152) / 600) * 72; // 526.4 pt: the layer frame's width on Origin's page

describe("pairedImportLook", () => {
  it("takes each column's own shape and colour, and sizes as shares of the frame's width", () => {
    const look = pairedImportLook(fig());
    expect(look?.marks.map((m) => [m.shape, m.color])).toEqual([["square", "#515151"], ["square", "#f14040"], ["square", "#1a6fdf"]]);
    expect(look?.marks[0].rel).toBeCloseTo(8 / FRAME_PT, 9);
    expect(look?.line).toEqual({ color: "#000000", rel: 1 / FRAME_PT });
    expect(look?.key?.labels).toEqual(["C", "D", "E"]);
    expect(look?.noXLabels).toBe(true);
  });
  it("draws no key where the layer shows no legend, and shows X labels where the page does", () => {
    const look = pairedImportLook(fig({ show_legend: false, tick_labels_hidden: [] } as Partial<OriginFigure>));
    expect(look?.key).toBeUndefined();
    expect(look?.noXLabels).toBeUndefined();
  });
  it.each([
    ["no connect line", { pair_line: undefined }],
    ["no frame", { frame: null }],
    ["no page resolution", { page: { width: 1, height: 1 } }],
    ["one column", { curves: [curves[0]] }],
    ["a shape the app does not draw", { curves: [curves[0], curve("D", "#000000", { symbol: "star" })] }],
    ["a column without a size", { curves: [curves[0], curve("D", "#000000", { symbolSize: undefined })] }],
    ["a column without a colour", { curves: [curves[0], curve("D", "", {})] }],
  ])("seeds nothing for %s", (_name, over) => {
    expect(pairedImportLook(fig(over as Partial<OriginFigure>))).toBeUndefined();
  });
});

describe("the saved look", () => {
  const good = { marks: [{ shape: "square", rel: 0.015, color: "#515151" }, { shape: "circle", rel: 0.02, color: "#AA0000" }], line: { color: "#000000", rel: 0.002 }, key: { labels: ["C", "D"] }, noXLabels: true };
  it("round trips through the dist2Extra cleaner", () => {
    expect(cleanDist2Extra({ pairedLook: good }).pairedLook).toEqual({ ...good, marks: [good.marks[0], { ...good.marks[1], color: "#aa0000" }] });
  });
  it.each([
    ["a shape off the list", { ...good, marks: [{ ...good.marks[0], shape: "hexagon" }, good.marks[1]] }],
    ["a size that is not a share", { ...good, marks: [{ ...good.marks[0], rel: 4 }, good.marks[1]] }],
    ["a colour that is not a hex", { ...good, marks: [{ ...good.marks[0], color: "red" }, good.marks[1]] }],
    ["one marker", { ...good, marks: [good.marks[0]] }],
  ])("drops the whole look for %s", (_name, bad) => {
    expect(cleanPairedLook(bad)).toBeUndefined();
  });
  it("drops a key that does not name one column per marker, keeping the rest", () => {
    const got = cleanPairedLook({ ...good, key: { labels: ["C"] } });
    expect(got?.key).toBeUndefined();
    expect(got?.marks).toHaveLength(2);
  });
  it("travels to the export in snake case", () => {
    expect(pairedImportWire(cleanPairedLook(good))).toEqual({
      pair_look: { marks: [{ shape: "square", rel: 0.015, color: "#515151" }, { shape: "circle", rel: 0.02, color: "#aa0000" }], line: { color: "#000000", rel: 0.002 }, key: ["C", "D"], no_x_labels: true },
    });
    expect(pairedImportWire(undefined)).toEqual({});
  });
});

describe("a paired page's columns as the stage's picks (F-1090, F-1236)", () => {
  const book: Dataset = {
    id: "b", name: "Book306",
    data: {
      time: [1, 2, 3], values: [[0.1, 0.2], [0.2, 0.3], [0.3, 0.4]], labels: ["D", "E"], units: ["", ""],
      metadata: { origin_book: "Book306", origin_column_names: ["D", "E"], x_column_name: "C", x_column_long: "Therapy Period 1" },
    },
  };
  it("puts the X-designated first column as the value, the second as histCols and the rest as pairedMore", () => {
    const st = figureStatState(fig(), book);
    expect(st.statPicks?.mode).toBe("paired");
    expect(st.statPicks?.cols?.value?.[0]).toBe(-1); // the sheet's X column, plotted as the first of the pair
    expect(st.statPicks?.histCols).toEqual([0]);
    expect(st.statPicks?.pairedMore).toEqual([1]);
    expect(st.statPicks?.dist2Extra?.pairedLook?.marks).toHaveLength(3);
  });
  it("keeps a two-column pair as before: no pairedMore, no look without the page's line", () => {
    const st = figureStatState(fig({ curves: curves.slice(0, 2), pair_line: undefined }), book);
    expect(st.statPicks?.histCols).toEqual([0]);
    expect(st.statPicks?.pairedMore).toBeUndefined();
    expect(st.statPicks?.dist2Extra?.pairedLook).toBeUndefined();
  });
});
