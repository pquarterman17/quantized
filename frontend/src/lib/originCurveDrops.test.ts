import { describe, expect, it } from "vitest";

// F-1040: an `.opj` plot with vertical drop lines draws them as the app's own drop-line series style
// (`SeriesStyle.dropLines`), through the same apply path and export wire as any plot's drop lines.
import { originCurveSeriesStyle } from "./originCurveText";
import { figureChannelSelection } from "./originFigureSelection";
import { buildExportStyles } from "./exportStyles";
import type { Dataset, OriginFigure } from "./types";

const ds: Dataset = {
  id: "b1",
  name: "Xrd",
  data: { time: [0], values: [[1, 2]], labels: ["J", "L"], units: ["", ""], metadata: { origin_book: "Xrd", x_column_name: "A", origin_column_names: ["J", "L"] } },
};
const figure = (curves: NonNullable<OriginFigure["curves"]>): OriginFigure => ({
  name: "Graph1", x_from: 0, x_to: 1, x_log: false, y_from: 0, y_to: 1, y_log: false, n_curves: curves.length, annotations: [], curves,
});

describe("an Origin drop-line plot", () => {
  it("a stick-only plot has no line and no symbol, only solid sticks of its colour and width", () => {
    const st = originCurveSeriesStyle({ style: "drops", dropLines: "vertical", dropWidth: 3, color: "#008000" });
    expect(st).toMatchObject({ width: 0, color: "#008000", dropLines: "x", dropDash: "solid", dropWidth: 3 });
    expect(st?.marker).toBeUndefined();
    expect(st?.originPt).toBeUndefined(); // no line width of its own
  });

  it("a scatter with drop lines keeps its symbols and gains the sticks", () => {
    const st = originCurveSeriesStyle({ style: "scatter", symbol: "square", symbolSize: 3, dropLines: "vertical" });
    expect(st).toMatchObject({ marker: true, width: 0, markerShape: "square", dropLines: "x", dropDash: "solid" });
    expect(st?.dropWidth).toBeUndefined(); // the record states none: the default stick
  });

  it("horizontal drop lines (F-1120) run to the Y axis, both kinds to both", () => {
    expect(originCurveSeriesStyle({ style: "line_symbol", dropLines: "horizontal" })).toMatchObject({ dropLines: "y", dropDash: "solid" });
    expect(originCurveSeriesStyle({ style: "scatter", dropLines: "both" })).toMatchObject({ dropLines: "both" });
    const st = originCurveSeriesStyle({ style: "drops", dropLines: "horizontal", color: "#ff0000" });
    expect(st).toMatchObject({ width: 0, dropLines: "y", color: "#ff0000" });
    expect(st?.marker).toBeUndefined();
  });

  it("horizontal drop lines reach the export wire as drop_lines y", () => {
    const sel = figureChannelSelection(figure([{ book: "Xrd", x: "A", y: "J", style: "line_symbol", dropLines: "horizontal" }]), ds);
    expect(buildExportStyles(sel!.yKeys, sel!.styles)?.[0]).toMatchObject({ drop_lines: "y", drop_dash: "solid" });
  });

  it("an explicit drop-line colour and width reach the style and the export wire (F-1120)", () => {
    const st = originCurveSeriesStyle({ style: "line_symbol", color: "#112233", dropLines: "both", dropWidth: 0.5, dropColor: "#BAED6D" });
    expect(st).toMatchObject({ dropLines: "both", dropWidth: 0.5, dropColor: "#baed6d", color: "#112233" });
    const sel = figureChannelSelection(figure([{ book: "Xrd", x: "A", y: "J", style: "drops", dropLines: "vertical", dropWidth: 0.5, dropColor: "#BAED6D" }]), ds);
    expect(buildExportStyles(sel!.yKeys, sel!.styles)?.[0]).toMatchObject({ drop_lines: "x", drop_width: 0.5, drop_color: "#baed6d" });
    expect(originCurveSeriesStyle({ style: "scatter", dropLines: "vertical", dropColor: "red" })).not.toHaveProperty("dropColor");
  });

  it("a plot without the flag gets none, and a column plot never does", () => {
    expect(originCurveSeriesStyle({ style: "line", color: "#ff0000" })?.dropLines).toBeUndefined();
    const col = originCurveSeriesStyle({ plotType: "column", dropLines: "vertical" });
    expect(col).not.toHaveProperty("dropLines");
  });

  it("reaches the export wire as drop lines with their width and dash", () => {
    const sel = figureChannelSelection(figure([{ book: "Xrd", x: "A", y: "J", style: "drops", dropLines: "vertical", dropWidth: 3, color: "#008000" }]), ds);
    const wire = buildExportStyles(sel!.yKeys, sel!.styles);
    expect(wire?.[0]).toMatchObject({ drop_lines: "x", drop_width: 3, drop_dash: "solid", width: 0 });
    expect(wire?.[0]?.marker).toBeUndefined();
  });
});
