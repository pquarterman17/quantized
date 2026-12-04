// The columns a curve's style names (size, colour, text, fill band, labels) follow a column removal, insert or move, in the live view, a plot
// window and a saved figure, and the export request built after it names the same columns (wave 53). A removed column drops only what cannot be
// drawn without it, with the colour scale / fixed size range that belonged to it. Truth is the column LABEL.
import { beforeEach, describe, expect, it } from "vitest";

import { buildExportStyles } from "../lib/exportStyles";
import { createFigureDocument } from "../lib/figureDocument";
import { defaultPlotView, type PlotWindow } from "../lib/plotview";
import type { Dataset, SeriesStyle } from "../lib/types";
import { useApp } from "./useApp";
import { deleteColumns, insertColumn, moveColumn } from "./worksheetColumns";

const L = ["Y", "EY", "SZ", "CL", "TX"];
const ds = (): Dataset => ({
  id: "d", name: "d",
  data: { time: [0, 1], values: [L.map((_, c) => c), L.map((_, c) => c + 10)], labels: [...L], units: L.map(() => ""), metadata: {} },
});
const styles = (): Record<number, SeriesStyle> => ({
  0: {
    sizeBy: 2, sizeMin: 1, sizeMax: 9, sizeScale: "sqrt", colorBy: 3, colorScale: { levels: 4, min: 0, max: 8 },
    markerTextFrom: 4, fill: { vs: 1 }, labels: { mode: "all", what: "column", key: 4 },
  },
});
const st = () => useApp.getState();
const label = (ref: number | null | undefined): string | undefined => (ref == null ? undefined : st().datasets[0].data.labels[ref]);
const names = (s: SeriesStyle | undefined) => ({
  sizeBy: label(s?.sizeBy), colorBy: label(s?.colorBy), text: label(typeof s?.markerTextFrom === "number" ? s.markerTextFrom : undefined),
  vs: label(typeof s?.fill === "object" ? s.fill.vs : undefined), labelKey: label(s?.labels?.key),
});
const on = (s: Record<number, SeriesStyle>, name: string): SeriesStyle => s[st().datasets[0].data.labels.indexOf(name)];
const every = (fn: (s: Record<number, SeriesStyle>) => void) => {
  fn(st().seriesStyles);
  fn(st().plotWindows[0].view.seriesStyles);
  fn(st().editableFigures[0].plot.view.seriesStyles);
};

beforeEach(() => {
  const win: PlotWindow = {
    id: "w", kind: "plot", title: "W", datasetId: "d", geometry: { x: 0, y: 0, w: 300, h: 200 }, z: 1, winState: "normal",
    view: { ...defaultPlotView(), yKeys: [0], seriesStyles: styles() }, bg: "theme", linkGroup: null, pinned: false,
  };
  const fig = createFigureDocument({ id: "f", name: "F", datasetId: "d", view: { ...defaultPlotView(), yKeys: [0], seriesStyles: styles() } });
  useApp.setState({ datasets: [ds()], activeId: "d", yKeys: [0], seriesStyles: styles(), plotWindows: [win], focusedWindowId: null, editableFigures: [fig], history: [], future: [] });
});

const FULL = { sizeBy: "SZ", colorBy: "CL", text: "TX", vs: "EY", labelKey: "TX" };

describe("a column named by a style follows the worksheet", () => {
  it("insert and move: every reference keeps its column, in the live view, a window and a saved figure", () => {
    insertColumn("d", 1);
    every((s) => expect(names(on(s, "Y"))).toEqual(FULL));
    moveColumn("d", 4, 0);
    every((s) => expect(names(on(s, "Y"))).toEqual(FULL));
    moveColumn("d", 0, 3);
    every((s) => expect(names(on(s, "Y"))).toEqual(FULL));
  });
  it("removing an unrelated column shifts the references and keeps the colour scale and the size range", () => {
    deleteColumns("d", [1]);
    every((s) => {
      expect(names(on(s, "Y"))).toMatchObject({ sizeBy: "SZ", colorBy: "CL", text: "TX", vs: undefined });
      expect(on(s, "Y")).toMatchObject({ colorScale: { levels: 4, min: 0, max: 8 }, sizeMin: 1, sizeMax: 9, sizeScale: "sqrt" });
    });
  });
  it("removing the colour column takes the colour scale with it, and only that", () => {
    deleteColumns("d", [3]);
    every((s) => {
      expect(names(on(s, "Y"))).toMatchObject({ colorBy: undefined, sizeBy: "SZ" });
      expect(on(s, "Y")).not.toHaveProperty("colorScale");
      expect(on(s, "Y")).toMatchObject({ sizeMin: 1, sizeScale: "sqrt" });
    });
  });
  it("removing the size column takes the fixed range with it", () => {
    deleteColumns("d", [2]);
    every((s) => {
      expect(on(s, "Y")).not.toHaveProperty("sizeBy");
      expect(on(s, "Y")).not.toHaveProperty("sizeMin");
      expect(on(s, "Y")).toMatchObject({ colorBy: expect.any(Number), colorScale: { levels: 4 } });
    });
  });
  it("the export request built after a move names the moved columns", () => {
    moveColumn("d", 2, 0);
    const wire = buildExportStyles([st().datasets[0].data.labels.indexOf("Y")], st().seriesStyles, null, false)[0];
    expect(label(wire?.size_by)).toBe("SZ");
    expect(label(wire?.color_by)).toBe("CL");
    expect(wire).toMatchObject({ size_min: 1, size_max: 9, size_scale: "sqrt", color_scale: { levels: 4, min: 0, max: 8 } });
  });
});
