// The DEFAULT marker size shrinks with the row count, on the canvas and in the export request alike; a size the
// series carries (Series card, saved style, imported Origin symbol size) never does.

import { describe, expect, it } from "vitest";

import type { FigureSpec } from "./api/figures";
import { withDefaultTrace } from "./exportDefaultTrace";
import { toWireSeriesStyles } from "./exportStyles";
import { DENSE_MARKER_MIN, defaultMarkerSize, denseMarkerSize } from "./markerDensity";
import type { PlotPayload } from "./plotdata";
import type { SeriesStyle } from "./types";
import { buildSeriesDefs } from "./uplotSeries";

const COLORS = { accentColor: "#00f", inkColor: "#fff", inkDimColor: "#888", isDarkBg: true };
const payload = (n: number): PlotPayload => ({
  data: [Array.from({ length: n }, (_, i) => i), Array.from({ length: n }, (_, i) => i + 1)],
  series: [{ label: "y", unit: "" }],
  xLabel: "x",
  xUnit: "",
} as PlotPayload);
type Opts = Parameters<typeof buildSeriesDefs>[1];
/** The marker size the canvas draws for the one data series. */
const canvas = (n: number, trace: "Scatter" | "Line + markers", style?: SeriesStyle): number | undefined => {
  const p = payload(n);
  const opts = { defaultTrace: trace, baseLineWidth: 1.5, seriesStyles: style ? [style] : [] } as Opts;
  return (buildSeriesDefs(p, opts, ["y"], true, COLORS).series[1]!.points as { size?: number; qzSize?: number }).qzSize
    ?? (buildSeriesDefs(p, opts, ["y"], true, COLORS).series[1]!.points as { size?: number }).size;
};
const spec = (n: number, style: Record<string, unknown> | null): FigureSpec =>
  ({ dataset: { time: [], values: Array.from({ length: n }, () => [1]), labels: ["y"], units: [""] }, y_keys: [0], series_styles: [style] }) as unknown as FigureSpec;
/** The marker size the export request carries for the one data series. */
const wire = (n: number, trace: "Scatter" | "Line + markers", style: Record<string, unknown> | null = null) =>
  withDefaultTrace(spec(n, style), trace, {}).series_styles?.[0]?.marker_size;

describe("markerDensity: the rule", () => {
  it("keeps the preferred size to 200 rows, then sqrt(200/n), floored at 2", () => {
    expect(denseMarkerSize(5, 50)).toBe(5);
    expect(denseMarkerSize(5, 200)).toBe(5);
    expect(denseMarkerSize(5, 401)).toBeCloseTo(5 * Math.sqrt(200 / 401), 10);
    expect(denseMarkerSize(5, 401)).toBeGreaterThan(denseMarkerSize(5, 800));
    expect(denseMarkerSize(5, 2000)).toBe(DENSE_MARKER_MIN);
    expect(denseMarkerSize(1.5, 1000)).toBe(1.5); // never grows past the preferred size
    expect(defaultMarkerSize(undefined)).toBe(5); // unknown row count: the preferred size
  });
});

describe("a default marker shrinks, a set size never does", () => {
  for (const trace of ["Scatter", "Line + markers"] as const) {
    it(`${trace}: canvas and export agree at 50, 401 and 2000 rows`, () => {
      for (const n of [50, 401, 2000]) {
        expect(canvas(n, trace)).toBeCloseTo(denseMarkerSize(5, n), 10);
        expect(wire(n, trace)).toBeCloseTo(denseMarkerSize(5, n), 10);
      }
      expect(canvas(2000, trace)).toBe(2);
      expect(canvas(50, trace)).toBe(5);
    });
    it(`${trace}: an explicit size is untouched on the canvas and in the request`, () => {
      expect(canvas(2000, trace, { marker: true, markerSize: 8 })).toBe(8);
      expect(wire(2000, trace, { marker: true, marker_size: 8 })).toBe(8);
    });
  }
  it("an imported Origin symbol size (carried as markerSize) is untouched at any row count", () => {
    expect(canvas(5000, "Scatter", { marker: true, markerSize: 7.5, originPt: { markerSize: 7.5 } } as SeriesStyle)).toBe(7.5);
  });
  it("a marker with no size on the wire gets the default for the row count; a sized one keeps its size", () => {
    expect(toWireSeriesStyles([{ marker: true }], false, 2000)[0]?.marker_size).toBe(2);
    expect(toWireSeriesStyles([{ marker: true }], false, 100)[0]?.marker_size).toBe(5);
    expect(toWireSeriesStyles([{ marker: true }], false)[0]?.marker_size).toBe(5);
    expect(toWireSeriesStyles([{ marker: true, marker_size: 9 }], false, 2000)[0]?.marker_size).toBe(9);
  });
});

describe("an imported Origin curve never takes the dense-plot default", () => {
  it("a symbol curve with no decoded size states the preferred size; a decoded size is kept", async () => {
    const { originCurveSeriesStyle } = await import("./originCurveText");
    expect(originCurveSeriesStyle({ style: "scatter", symbol: "circle" } as never)?.markerSize).toBe(5);
    expect(originCurveSeriesStyle({ style: "line_symbol" } as never)?.markerSize).toBe(5);
    expect(originCurveSeriesStyle({ style: "line" } as never)?.markerSize).toBeUndefined();
    const sized = originCurveSeriesStyle({ style: "scatter", symbol: "circle", symbolSize: 9 } as never);
    expect(sized?.markerSize).toBeGreaterThan(0);
    expect(canvas(5000, "Scatter", sized!)).toBe(sized!.markerSize);
    expect(canvas(5000, "Scatter", originCurveSeriesStyle({ style: "scatter", symbol: "circle" } as never)!)).toBe(5);
  });
});
