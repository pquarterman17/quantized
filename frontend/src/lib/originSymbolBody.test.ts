import { describe, expect, it } from "vitest";

// F-1800: what an imported open symbol shows (a body in its fill colour, white where the fill is automatic), Origin's dot
// centre and the symbol's own edge thickness reach the series style, the canvas and the export request.
import { buildExportStyles, toWireSeriesStyles } from "./exportStyles";
import { seriesPoints } from "./markers";
import { originCurveSeriesStyle } from "./originCurveText";
import { originSizedKeys } from "./originPageScale";
import { symbolPoints } from "./symbolDetails";
import { originEdged } from "./symbolLook";
import { needsPainter, type PaintSpec } from "./symbolPainter";
import type { SeriesStyle } from "./types";

const open = { style: "scatter", symbol: "circle", symbolSize: 10, color: "#ff0000", markerFill: "solid", markerFillColor: "#FFFFFF" } as const;
// the contrast rule of a LINE turns a near-white colour into the ink on a light canvas
const contrast = (c: string) => (c.toLowerCase() === "#ffffff" ? "#111111" : c);
const points = (style: SeriesStyle) => symbolPoints(seriesPoints(style, "Line", "#ff0000"), style, "#ff0000", contrast) as { fill?: unknown; stroke?: unknown; qzPaint?: PaintSpec };

describe("an imported open symbol", () => {
  it("keeps its white body on screen and in the export request", () => {
    const style = originCurveSeriesStyle(open)!;
    expect(style).toMatchObject({ marker: true, markerFill: "solid", markerFillColor: "#FFFFFF", color: "#ff0000" });
    expect(points(style).fill).toBe("#FFFFFF"); // not the ink: the edge is what stands out
    const wire = toWireSeriesStyles(buildExportStyles([0], { 0: style }), false)[0]!;
    expect(wire).toMatchObject({ marker: true, marker_face: "#ffffff" });
    expect(wire).not.toHaveProperty("marker_fill", "hollow");
  });

  it("a hollow one has no body and a dot centre carries Origin's small dot", () => {
    const hollow = originCurveSeriesStyle({ ...open, markerFill: "hollow", markerFillColor: undefined })!;
    expect(hollow.markerFill).toBe("hollow");
    expect(hollow).not.toHaveProperty("markerFillColor");
    const dot = originCurveSeriesStyle({ ...open, markerInterior: "smalldot" })!;
    expect(points(dot).qzPaint).toMatchObject({ interior: "smalldot", fill: "#FFFFFF", edge: "#ff0000" });
    expect(toWireSeriesStyles(buildExportStyles([0], { 0: dot }), false)[0]).toMatchObject({ marker_interior: "smalldot" });
  });

  it("a line plot's latent symbol takes none of it", () => {
    const line = originCurveSeriesStyle({ ...open, style: "line", markerEdgeWidth: 2 })!;
    for (const k of ["marker", "markerFill", "markerFillColor", "markerEdgeWidth"]) expect(line).not.toHaveProperty(k);
  });
});

describe("a body in the colour of its edge", () => {
  // the contrast rule on a dark canvas turns black into the light ink
  const dark = (c: string) => (c.toLowerCase() === "#000000" ? "#eef0f6" : c);
  const black: SeriesStyle = { marker: true, markerShape: "square", color: "#000000", markerEdge: "#000000", markerFill: "solid", markerFillColor: "#000000" };
  const drawn = (style: SeriesStyle, color: (c: string) => string, ink: string) =>
    symbolPoints(seriesPoints(style, "Line", ink), style, ink, color) as { fill?: unknown; stroke?: unknown };

  it("is one solid symbol that follows its edge, on a dark and on a light canvas", () => {
    expect(drawn(black, dark, "#eef0f6")).toMatchObject({ stroke: "#eef0f6", fill: "#eef0f6" });
    expect(drawn(black, (c) => c, "#000000")).toMatchObject({ stroke: "#000000", fill: "#000000" });
    const white: SeriesStyle = { ...black, color: "#FFFFFF", markerEdge: "#FFFFFF", markerFillColor: "#ffffff" };
    expect(drawn(white, contrast, "#111111")).toMatchObject({ stroke: "#111111", fill: "#111111" });
  });

  it("and the legend sample does the same; a body unlike its edge stays as stored", async () => {
    const { legendRowStyle } = await import("../components/Stage/legendRowStyle");
    const row = (style: SeriesStyle, isDark: boolean) => legendRowStyle({ label: "y", unit: "" }, 0, [style], null, isDark, isDark ? "#eef0f6" : "#111111").sample;
    const solid = row(black, true);
    expect(solid?.markerFillColor).toBe(solid?.markerEdge);
    expect(solid?.markerFillColor).not.toBe("#000000");
    expect(row(black, false)?.markerFillColor).toBe("#000000");
    expect(row({ ...black, markerFillColor: "#FF0000" }, true)?.markerFillColor).toBe("#FF0000");
  });
});

describe("an open symbol with a black edge on a dark canvas", () => {
  const dark = (c: string) => (c.toLowerCase() === "#000000" ? "#eef0f6" : c);
  const openBlack: SeriesStyle = { marker: true, markerShape: "square", color: "#000000", markerEdge: "#000000", markerFill: "solid", markerFillColor: "#FFFFFF" };
  const drawn = (style: SeriesStyle, color: (c: string) => string) =>
    symbolPoints(seriesPoints(style, "Line", color("#000000")), style, color("#000000"), color) as { fill?: unknown; stroke?: unknown; qzPaint?: PaintSpec };

  it("stays open: the white body is Origin's page, not a light marker", () => {
    expect(drawn(openBlack, dark)).toMatchObject({ stroke: "#eef0f6", fill: "transparent" });
    expect(drawn(openBlack, (c) => c)).toMatchObject({ stroke: "#000000", fill: "#FFFFFF" }); // a light canvas: as stored
    const noEdgeKey: SeriesStyle = { ...openBlack, markerEdge: undefined };
    expect(drawn(noEdgeKey, dark).fill).toBe("transparent");
  });

  it("keeps the dot of a dot-centre symbol in the edge's ink", () => {
    expect(drawn({ ...openBlack, markerInterior: "smalldot" }, dark).qzPaint).toMatchObject({ interior: "smalldot", edge: "#eef0f6", fill: "transparent" });
  });

  it("and so does its legend sample", async () => {
    const { legendRowStyle } = await import("../components/Stage/legendRowStyle");
    const row = (isDark: boolean) => legendRowStyle({ label: "y", unit: "" }, 0, [openBlack], null, isDark, isDark ? "#eef0f6" : "#111111").sample;
    expect(row(true)?.markerFillColor).toBe("transparent");
    expect(row(false)?.markerFillColor).toBe("#FFFFFF");
  });
});

describe("Origin's own edge thickness", () => {
  const plain = originCurveSeriesStyle({ ...open, markerEdgeWidth: 2 })!;
  // the page's size is decoded (`lib/originPageInfo.ts` puts it on the style at the import): the export scales by it
  const edged: SeriesStyle = { ...plain, originPt: { ...plain.originPt, page: { w: 6, h: 4 } as never } };

  it("is the style's edge width and scales with the page like the size", () => {
    expect(edged.markerEdgeWidth).toBe(2);
    expect(edged.originPt).toMatchObject({ markerEdgeWidth: 2, markerSize: edged.markerSize });
    expect(originSizedKeys(edged)).toEqual(["marker_size", "marker_edge_width"]);
    expect(originSizedKeys({ ...edged, markerEdgeWidth: 3 })).toEqual(["marker_size"]); // typed by the user: drawn as typed
    expect(toWireSeriesStyles(buildExportStyles([0], { 0: edged }), false)[0]).toMatchObject({ marker_edge_width: 2 });
  });

  it("lies inside the size on screen: the painter draws the glyph that much smaller", () => {
    expect(originEdged(edged)).toBe(true);
    expect(needsPainter(edged)).toBe(true);
    expect(points(edged).qzPaint).toMatchObject({ size: edged.markerSize! - 2, edgeW: 2 });
    const typed: SeriesStyle = { ...edged, markerEdgeWidth: 3 };
    expect(originEdged(typed)).toBe(false);
    expect(points(typed).qzPaint).toBeUndefined(); // a width the user typed keeps the app's rule
    expect(needsPainter({ marker: true, markerEdgeWidth: 2 })).toBe(false);
  });

  it("without a decoded page the edge is outside the size on screen, as the export draws it then", () => {
    expect(originEdged(plain)).toBe(false);
    expect(points(plain).qzPaint).toBeUndefined();
  });

  it("a bad or absent thickness is not passed on", () => {
    for (const w of [0, -1, 21, Number.NaN]) expect(originCurveSeriesStyle({ ...open, markerEdgeWidth: w })).not.toHaveProperty("markerEdgeWidth");
  });
});

describe("the legend sample of an open symbol", () => {
  it("keeps the white body the canvas draws, on a light and on a dark canvas", async () => {
    const { legendRowStyle } = await import("../components/Stage/legendRowStyle");
    const style = originCurveSeriesStyle(open)!;
    for (const dark of [false, true]) {
      const { sample } = legendRowStyle({ label: "y", unit: "" }, 0, [style], null, dark, dark ? "#eef0f6" : "#111111");
      expect(sample?.markerFillColor).toBe("#FFFFFF");
    }
  });
});
