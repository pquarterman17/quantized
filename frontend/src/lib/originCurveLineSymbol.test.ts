import { describe, expect, it } from "vitest";
import { originCurveSeriesStyle } from "./originCurveText";

// F-1420: a LINE plot (Origin plot 200) draws no symbols, whatever shape and size its record carries latent.
describe("a line plot's latent symbol", () => {
  const latent = { symbol: "circle", symbolSize: 5, lineWidth: 0.2, color: "#336699" } as const;

  it("draws no marker, on screen or in the export style, for a plain line", () => {
    const st = originCurveSeriesStyle({ ...latent, style: "line" });
    expect(st).toMatchObject({ width: 0.2, color: "#336699" });
    expect(st?.marker).toBeUndefined();
    expect(st?.markerShape).toBeUndefined();
    expect(st?.markerSize).toBeUndefined();
    expect(st?.originPt?.markerSize).toBeUndefined();
  });

  it("keeps the symbols of a line + symbol and of a scatter plot", () => {
    expect(originCurveSeriesStyle({ ...latent, style: "line_symbol" })).toMatchObject({ marker: true, markerShape: "circle" });
    expect(originCurveSeriesStyle({ ...latent, style: "scatter" })).toMatchObject({ marker: true, markerShape: "circle", width: 0 });
  });

  it("keeps the marker when the plot family was not recovered", () => {
    expect(originCurveSeriesStyle({ ...latent })).toMatchObject({ marker: true, markerShape: "circle" });
  });

  it("drops a latent kind symbol too (a shape outside the glyph names)", () => {
    const st = originCurveSeriesStyle({ style: "line", symbol: "diamond_x" as never, symbolSize: 5 });
    expect(st?.marker).toBeUndefined();
    expect(st?.markerKind).toBeUndefined();
  });
});
