import { describe, expect, it } from "vitest";

// F-430 on: the dash, the open or solid symbol and the symbol colours of a decoded Origin curve reach
// the series style of the plot, through the same apply path as the colour and the shape.
import { originCurveSeriesStyle } from "./originCurveText";
import { figureChannelSelection } from "./originFigureSelection";
import { buildExportStyles } from "./exportStyles";
import type { Dataset, OriginFigure } from "./types";

const figure = (curves: NonNullable<OriginFigure["curves"]>): OriginFigure => ({
  name: "Graph1",
  x_from: 0,
  x_to: 1,
  x_log: false,
  y_from: 0,
  y_to: 1,
  y_log: false,
  n_curves: curves.length,
  annotations: [],
  curves,
});

const ds: Dataset = {
  id: "b1",
  name: "Co",
  data: {
    time: [0],
    values: [[1, 2, 3]],
    labels: ["B", "C", "D"],
    units: ["", "", ""],
    metadata: { origin_book: "Co", x_column_name: "A", origin_column_names: ["B", "C", "D"] },
  },
};

describe("originCurveSeriesStyle: how a curve looks", () => {
  it("draws a decoded dash on a line, never on a scatter", () => {
    // a dot keeps its name and carries the marker: Origin's lengths at the line's width, not the app's own 2 4 (F-710)
    expect(originCurveSeriesStyle({ style: "line", lineStyle: "dotted" })).toEqual({
      width: 1.5,
      line: "dotted",
      dash: "origin",
    });
    expect(originCurveSeriesStyle({ style: "scatter", lineStyle: "dashed" })).toEqual({
      marker: true,
      width: 0,
      markerSize: 5,
    });
  });

  it("keeps the dash of a step line", () => {
    const st = originCurveSeriesStyle({ style: "line", plotType: "step", lineStyle: "dashed" });
    expect(st).toMatchObject({ step: "post", line: "dashed", dash: "origin" });
  });

  it("keeps the name of a dash and a dot, with the marker; the five newer kinds need none", () => {
    expect(originCurveSeriesStyle({ style: "line", lineWidth: 2, lineStyle: "dashed" })).toMatchObject({ line: "dashed", dash: "origin", width: 2 });
    expect(originCurveSeriesStyle({ style: "line", lineWidth: 4, lineStyle: "dotted" })).toMatchObject({ line: "dotted", dash: "origin", width: 4 });
    expect(originCurveSeriesStyle({ style: "line", lineWidth: 2, lineStyle: "solid" })).not.toHaveProperty("dash");
    for (const kind of ["dashdot", "dashdotdot", "shortdash", "shortdot", "shortdashdot"] as const) {
      const st = originCurveSeriesStyle({ style: "line", lineWidth: 2, lineStyle: kind });
      expect(st).toMatchObject({ line: kind });
      expect(st).not.toHaveProperty("dash"); // the width-scaled kind draws Origin's lengths itself
    }
  });

  it("passes the interior, opacity and edge colour of a symbol curve", () => {
    const st = originCurveSeriesStyle({
      style: "line_symbol",
      symbol: "circle",
      color: "#0000FF",
      markerFill: "hollow",
      markerAlpha: 0.5,
      markerEdge: "#FF0000",
    });
    expect(st).toMatchObject({
      marker: true,
      markerFill: "hollow",
      markerAlpha: 0.5,
      markerEdge: "#FF0000",
      color: "#0000FF",
    });
  });

  it("gives a plain line (no symbols) no marker keys, and rejects a junk colour", () => {
    const st = originCurveSeriesStyle({ style: "line", markerFill: "solid", markerEdge: "#FF0000" });
    expect(st).toEqual({ width: 1.5 });
    const bad = originCurveSeriesStyle({ style: "line_symbol", symbol: "circle", markerEdge: "red" });
    expect(bad?.markerEdge).toBeUndefined();
  });
});

describe("the apply path: two curves told apart by their look", () => {
  it("keeps a dotted and a solid black curve different in the channel styles", () => {
    const fig = figure([
      { book: "Co", x: "A", y: "B", style: "line", color: "#000000", lineStyle: "solid" },
      { book: "Co", x: "A", y: "C", style: "line", color: "#000000", lineStyle: "dotted" },
    ]);
    const sel = figureChannelSelection(fig, ds);
    expect(sel?.styles[0]?.line).toBe("solid");
    expect(sel?.styles[1]?.line).toBe("dotted"); // Origin's lengths by marker, not as a list
    expect(sel?.styles[1]?.dash).toBe("origin");
  });

  it("tells an open marker from a solid one and a line without symbols from both", () => {
    const fig = figure([
      { book: "Co", x: "A", y: "B", style: "line", color: "#000000" },
      { book: "Co", x: "A", y: "C", style: "line_symbol", symbol: "circle", markerFill: "hollow" },
      { book: "Co", x: "A", y: "D", style: "line_symbol", symbol: "circle", markerFill: "solid" },
    ]);
    const sel = figureChannelSelection(fig, ds);
    expect(sel?.styles[0]?.marker).toBeUndefined();
    expect(sel?.styles[1]).toMatchObject({ marker: true, markerFill: "hollow" });
    expect(sel?.styles[2]).toMatchObject({ marker: true, markerFill: "solid" });
  });

  it("reaches the export wire: dash, interior and opacity", () => {
    const fig = figure([
      {
        book: "Co",
        x: "A",
        y: "B",
        style: "line_symbol",
        symbol: "circle",
        lineStyle: "dashed",
        markerFill: "hollow",
        markerAlpha: 0.4,
      },
    ]);
    const sel = figureChannelSelection(fig, ds);
    const wire = buildExportStyles(sel!.yKeys, sel!.styles);
    expect(wire?.[0]).toMatchObject({ line: "dashed", dash: "origin", marker_fill: "hollow", marker_alpha: 0.4 });
  });
});

describe("the cubic Spline connect (F-451)", () => {
  it("maps a decoded spline connect to the series style, on a line and a line + symbol curve only", () => {
    expect(originCurveSeriesStyle({ style: "line", connect: "spline" })).toEqual({ width: 1.5, connect: "spline" });
    expect(originCurveSeriesStyle({ style: "line_symbol", symbol: "circle", connect: "spline" })).toMatchObject({
      marker: true,
      connect: "spline",
    });
    expect(originCurveSeriesStyle({ style: "scatter", connect: "spline" })?.connect).toBeUndefined();
    expect(originCurveSeriesStyle({ style: "line" })?.connect).toBeUndefined();
  });

  it("reaches the channel styles and the export wire, and a step line stays a step line", () => {
    const fig = figure([
      { book: "Co", x: "A", y: "B", style: "line", connect: "spline" },
      { book: "Co", x: "A", y: "C", style: "line", plotType: "step", connect: "spline" },
      { book: "Co", x: "A", y: "D", style: "line" },
    ]);
    const sel = figureChannelSelection(fig, ds);
    expect(sel?.styles[0]?.connect).toBe("spline");
    expect(sel?.styles[1]?.connect).toBeUndefined();
    expect(sel?.styles[2]?.connect).toBeUndefined();
    const wire = buildExportStyles(sel!.yKeys, sel!.styles);
    expect(wire?.[0]).toMatchObject({ connect: "spline" });
  });
});

describe("a curve's own Y offset (F-450)", () => {
  it("is the style's yOffset on a linear Y axis and never on a log one", () => {
    const c = { style: "line" as const, yOffset: 560.29 };
    expect(originCurveSeriesStyle(c, { y_log: false })?.yOffset).toBe(560.29);
    expect(originCurveSeriesStyle(c, { y_log: true })?.yOffset).toBeUndefined();
    expect(originCurveSeriesStyle(c)?.yOffset).toBeUndefined(); // no figure: no claim
    expect(originCurveSeriesStyle({ style: "line" }, { y_log: false })?.yOffset).toBeUndefined();
  });
});

describe("the apply path: a curve's own Y offset (F-450)", () => {
  it("reaches the channel style on a linear Y axis, and not on a log one", () => {
    const curves = [
      { book: "Co", x: "A", y: "B", style: "line" as const, yOffset: 0 },
      { book: "Co", x: "A", y: "C", style: "line" as const, yOffset: 560.29 },
    ];
    const lin = figureChannelSelection(figure(curves), ds);
    expect(lin?.styles[0]?.yOffset).toBeUndefined();
    expect(lin?.styles[1]?.yOffset).toBe(560.29);
    const log = figureChannelSelection({ ...figure(curves), y_log: true }, ds);
    expect(log?.styles[1]?.yOffset).toBeUndefined();
  });
});

describe("a curve's own rows and its place in a bar group", () => {
  it("rows ride every kind of plot the backend gives them to, and barSide a column", () => {
    const line = originCurveSeriesStyle({ style: "line", rows: { from: 2, to: 9 } });
    expect(line?.rows).toEqual({ from: 2, to: 9 });
    const col = originCurveSeriesStyle({ plotType: "column", barSide: true, rows: { from: 0, to: 3 } });
    expect(col).toMatchObject({ bars: true, barSide: true, rows: { from: 0, to: 3 } });
    expect(originCurveSeriesStyle({ plotType: "column" })).not.toHaveProperty("barSide");
    expect(originCurveSeriesStyle({ style: "line" })).not.toHaveProperty("rows");
  });
});
