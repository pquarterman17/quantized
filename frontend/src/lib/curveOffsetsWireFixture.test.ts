// Per-curve offset and factor -- screen == export, pinned as a SHARED wire fixture (`tests/fixtures/wire/curve_offsets.json`).
// The canvas path (`logOffset.applyLogOffsets` for Y, `waterfallX.expandWaterfallX` for X, the order `Stage/usePlotPayload` runs them) and the
// export request (`figureSpec.buildFigureSpecFromDocument` -> `curveOffsets.curveOffsetWire`) are built from ONE view; the points each drawn curve
// puts on screen are frozen beside the request. `tests/test_export_curve_offsets.py` posts the request and reads every matplotlib line back.
// Regenerate only after a deliberate rule change:  CURVE_OFFSETS_FIXTURE_WRITE=1 npx vitest run src/lib/curveOffsetsWireFixture.test.ts

import { readFileSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";

import { createFigureDocument } from "./figureDocument";
import { buildFigureSpecFromDocument } from "./figureSpec";
import { expandWaterfallX } from "./waterfallX";
import { buildColumns } from "./plotdata";
import { defaultPlotView } from "./plotview";
import type { Dataset, SeriesStyle } from "./types";

const FIXTURE = join(dirname(fileURLToPath(import.meta.url)), "..", "..", "..", "tests", "fixtures", "wire", "curve_offsets.json");
const DATASET: Dataset = {
  id: "d1", name: "two curves",
  data: { time: [1, 2, 3], values: [[1, 10], [2, 20], [3, 30]], labels: ["A", "B"], units: ["", ""], metadata: {} },
};

const CASES: { name: string; yScale: "linear" | "log"; styles: Record<number, SeriesStyle> }[] = [
  { name: "linear", yScale: "linear", styles: { 0: { yOffset: 5, yFactor: 2 }, 1: { xOffset: 0.5, xFactor: 2 } } },
  { name: "log y, decades", yScale: "log", styles: { 0: { yOffset: 2, yFactor: 3 }, 1: { yFactor: 0.5 } } },
];

interface Drawn { label: string; x: number[]; y: number[] }

function screen(yScale: "linear" | "log", styles: Record<number, SeriesStyle>): Drawn[] {
  const channels = [0, 1];
  const base = buildColumns(DATASET.data, null, null, channels);
  const none = new Map();
  const cur = { seriesStyles: styles, plotted: channels, xScale: "linear", yScale, y2Keys: null, overlays: { fitOverlay: null, baselineOverlay: null, peakOverlay: null, derivOverlay: null } };
  const shown = expandWaterfallX(base, 2, 0, { errorBars: none, errorSpans: none, colorByColumns: none }, undefined, cur).displayPayload;
  const [x, ...ys] = shown.data as unknown as (number | null)[][];
  return channels.map((_c, s) => {
    const pts = x.flatMap((xv, r) => (xv != null && ys[s][r] != null ? [[xv, ys[s][r] as number]] : []));
    return { label: shown.series[s].label, x: pts.map((p) => p[0]), y: pts.map((p) => p[1]) };
  });
}

function request(yScale: "linear" | "log", styles: Record<number, SeriesStyle>) {
  const view = { ...defaultPlotView(), yKeys: [0, 1], yScale, seriesStyles: styles };
  return buildFigureSpecFromDocument(createFigureDocument({ id: "c1", name: "Offsets", datasetId: DATASET.id, view }), DATASET, "offsets", { fmt: "svg" });
}

describe("curve offsets: the shared screen/export wire fixture", () => {
  it("the request carries the resolved map (a log axis folded into the factor)", () => {
    expect(request("linear", CASES[0].styles).curve_offsets).toEqual([{ y_factor: 2, y_offset: 5 }, { x_factor: 2, x_offset: 0.5 }]);
    expect(request("log", CASES[1].styles).curve_offsets).toEqual([{ y_factor: 300 }, { y_factor: 0.5 }]);
  });

  it("the screen draws each curve at factor * value + offset", () => {
    expect(screen("linear", CASES[0].styles)).toEqual([
      { label: "A", x: [1, 2, 3], y: [7, 9, 11] },
      { label: "B", x: [2.5, 4.5, 6.5], y: [10, 20, 30] },
    ]);
  });

  it("no offsets, no field and no block layout", () => {
    expect(request("linear", {}).curve_offsets).toBeUndefined();
    expect(request("linear", { 0: { yFactor: 1, yOffset: 0, xOffset: 0 } }).curve_offsets).toBeUndefined();
  });

  it("an arrow curve takes no part; a fill against another column drops every X part", () => {
    const mk = (styles: Record<number, SeriesStyle>) => {
      const view = { ...defaultPlotView(), yKeys: [0, 1], seriesStyles: styles };
      return buildFigureSpecFromDocument(createFigureDocument({ id: "c4", name: "A", datasetId: DATASET.id, view }), DATASET, "a", { fmt: "svg" }).curve_offsets;
    };
    expect(mk({ 0: { yOffset: 2, vectors: { x2: 1, y2: 1 } as never }, 1: { yOffset: 3 } })).toEqual([{}, { y_offset: 3 }]);
    expect(mk({ 0: { fill: { vs: 1 } }, 1: { xOffset: 3, yOffset: 4 } })).toEqual([{}, { y_offset: 4 }]);
  });

  it("a second Y axis takes the Y part only", () => {
    const view = { ...defaultPlotView(), yKeys: [0, 1], y2Keys: [1], seriesStyles: { 1: { xOffset: 3, yOffset: 4 } } };
    const doc = createFigureDocument({ id: "c3", name: "Y2", datasetId: DATASET.id, view });
    expect(buildFigureSpecFromDocument(doc, DATASET, "y2", { fmt: "svg" }).curve_offsets).toEqual([{}, { y_offset: 4 }]);
  });

  it("a waterfall is in charge: no per-curve field", () => {
    const view = { ...defaultPlotView(), yKeys: [0, 1], waterfall: 0.2, seriesStyles: CASES[0].styles };
    const doc = createFigureDocument({ id: "c2", name: "W", datasetId: DATASET.id, view });
    expect(buildFigureSpecFromDocument(doc, DATASET, "w", { fmt: "svg" }).curve_offsets).toBeUndefined();
  });

  it("matches the committed fixture the backend half reads", () => {
    const fresh = CASES.map((c) => ({ name: c.name, request: request(c.yScale, c.styles), screen: screen(c.yScale, c.styles) }));
    if (process.env.CURVE_OFFSETS_FIXTURE_WRITE) writeFileSync(FIXTURE, `${JSON.stringify(fresh, null, 2)}\n`, "utf8");
    expect(JSON.parse(readFileSync(FIXTURE, "utf8"))).toEqual(JSON.parse(JSON.stringify(fresh)));
  });
});
