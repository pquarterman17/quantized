// F-255: the page export REQUEST of a scatter over a histogram strip carries the strip's proven bins on each series
// style, as the fixture's `page` case says (`tests/fixtures/wire/hist_series.json`; its Python half draws those bars
// through `figure_page.render_figure_page`: tests/test_hist_series.py).
import { readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

import { describe, expect, it } from "vitest";

import { originCurveSeriesStyle } from "./originCurveText";
import type { SpatialPanel } from "./multipanel";
import { defaultPageSetup } from "./pageGeometry";
import { buildSpatialPageRequest } from "./spatialPageExport";
import type { DataStruct, OriginCurve } from "./types";

const here = dirname(fileURLToPath(import.meta.url));
const { page } = JSON.parse(readFileSync(join(here, "../../../tests/fixtures/wire/hist_series.json"), "utf-8")) as {
  page: { time: number[]; columns: Record<string, number[]>; strip: { y: string[]; hist: unknown } };
};

describe("the page export of a histogram strip", () => {
  it("sends each strip series with the bins the import proved, and the scatter without", () => {
    const names = Object.keys(page.columns);
    const data: DataStruct = {
      time: page.time,
      values: page.time.map((_, r) => names.map((n) => page.columns[n][r])),
      labels: names, units: names.map(() => ""), metadata: {},
    };
    const curve = { book: "Book1", x: "", y: "C", plotType: "histogram", histBins: page.strip.hist } as OriginCurve;
    const style = originCurveSeriesStyle(curve)!;
    const panel = (over: Partial<SpatialPanel>): SpatialPanel => ({
      datasetId: "d", xKey: null, yKeys: [0], xLim: [0, 1], yLim: [0, 1], xLog: false, yLog: false, row: 0, col: 0,
      pageRect: { left: 0.1, top: 0.1, width: 0.8, height: 0.3 }, ...over,
    });
    const spec = buildSpatialPageRequest(
      [
        panel({}),
        panel({ yKeys: [1, 2], xLim: [-30, 90], row: 1, pageRect: { left: 0.1, top: 0.5, width: 0.8, height: 0.3 }, seriesStyles: { 1: style, 2: style } }),
      ],
      new Map([["d", data]]),
      defaultPageSetup(),
    )!;
    const strip = spec.panels[1].figure.series_styles as Record<string, unknown>[];
    expect(strip).toHaveLength(2);
    strip.forEach((s) => expect(s).toMatchObject({ hist: page.strip.hist, bars: true }));
    expect((spec.panels[0].figure.series_styles ?? []).every((s) => !s || !("hist" in s))).toBe(true);
  });
});
