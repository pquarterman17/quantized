// Line transparency (plan item 55), screen == export, pinned as a SHARED wire fixture
// (`tests/fixtures/wire/line_alpha.json`): per style, the exact request the app sends and what the canvas
// strokes with (the line's opacity, and whether the symbols stay opaque), read from the REAL series builder.
// The backend half (`tests/test_export_line_alpha.py`) posts each request and asserts matplotlib draws the
// same line opacity with opaque symbols.
//
// Regenerate only after a DELIBERATE rule change:
//   LINE_ALPHA_FIXTURE_WRITE=1 npx vitest run src/lib/lineAlphaFixture.test.ts

import { readFileSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import type uPlot from "uplot";
import { beforeAll, describe, expect, it } from "vitest";

import { createFigureDocument } from "./figureDocument";
import { buildFigureSpecFromDocument } from "./figureSpec";
import { loadMarks } from "./marksLoader";
import { buildColumns, composeDisplayPayload, effectiveChannels } from "./plotdata";
import { defaultPlotView, type PlotView } from "./plotview";
import type { Dataset, SeriesStyle } from "./types";
import { buildSeriesDefs } from "./uplotSeries";

const FIXTURE = join(dirname(fileURLToPath(import.meta.url)), "..", "..", "..", "tests", "fixtures", "wire", "line_alpha.json");
const COLORS = { accentColor: "#00f", inkColor: "#eef0f6", inkDimColor: "#888", isDarkBg: true };
const X = [0, 1, 2, 3, 4, 5];
const Y = [1, 2, 1.5, 3, 2.5, 4];
const DS: Dataset = { id: "d1", name: "alpha", data: { time: X, values: X.map((_, r) => [Y[r]]), labels: ["S"], units: ["au"], metadata: {} } };

const CASES: { name: string; style: SeriesStyle }[] = [
  { name: "30 percent transparent line with symbols", style: { color: "#3366cc", marker: true, markerSize: 7, lineAlpha: 0.7 } },
  { name: "hollow symbols stay opaque", style: { color: "#cc3311", marker: true, markerFill: "hollow", markerSize: 7, lineAlpha: 0.35 } },
  { name: "a line without symbols", style: { color: "#228833", lineAlpha: 0.5 } },
  { name: "a spline", style: { color: "#aa3377", connect: "spline", lineAlpha: 0.25 } },
  { name: "a step line", style: { color: "#ee7733", step: "mid", lineAlpha: 0.6 } },
  { name: "bars have no line to fade", style: { color: "#009988", bars: true, lineAlpha: 0.5 } },
  { name: "no line, no fade", style: { color: "#009988", width: 0, marker: true, lineAlpha: 0.5 } },
  { name: "opaque is the unset value", style: { color: "#009988", marker: true, lineAlpha: 1 } },
  { name: "an unstyled line is as before", style: { color: "#009988", marker: true } },
];

const viewOf = (style: SeriesStyle): PlotView => ({ ...defaultPlotView(), yKeys: [0], seriesStyles: { 0: style } });

function request(style: SeriesStyle) {
  const doc = createFigureDocument({ id: "w1", name: "A", datasetId: "d1", view: viewOf(style) });
  return buildFigureSpecFromDocument(doc, DS, "line-alpha", { fmt: "svg" });
}

/** The line's opacity the canvas strokes with, and the symbol stroke it keeps. */
function canvas(style: SeriesStyle) {
  const view = viewOf(style);
  const channels = effectiveChannels(DS.data, view.yKeys, view.xKey, DS.channelRoles, view.seriesOrder);
  const payload = composeDisplayPayload(buildColumns(DS.data, null, view.xKey, channels), {
    id: DS.id, waterfall: 0, dropped: new Set(), excludedDisplay: "hide",
    fitOverlay: null, baselineOverlay: null, peakOverlay: null, derivOverlay: null, selection: null,
  });
  const def = buildSeriesDefs(payload, { seriesStyles: [style] }, ["S"], true, COLORS).series[1] as uPlot.Series;
  const stroke = String(def.stroke);
  const m = /color-mix\(in oklab, (.+) ([\d.]+)%, transparent\)/.exec(stroke);
  const ptStroke = def.points?.stroke;
  return {
    line_opacity: m ? Math.round(Number(m[2])) / 100 : 1,
    symbols_opaque: !ptStroke || !String(ptStroke).includes("color-mix"),
  };
}

const fresh = () => ({
  rule:
    "Line transparency is the opacity of the connecting stroke only (line_alpha, 0 <= a < 1). Symbols, fills and error bars keep their own. Bars and a series with no line take none. The canvas strokes with a colour at that opacity; the export puts it in the line's colour and pins the marker colours opaque.",
  cases: CASES.map((c) => ({ name: c.name, request: request(c.style), canvas: canvas(c.style) })),
});

beforeAll(async () => {
  await loadMarks();
});

describe("line transparency, screen == export (shared wire fixture)", () => {
  it("only a fading line reaches the request", () => {
    const s = (i: number) => request(CASES[i].style).series_styles?.[0];
    expect(s(0)).toMatchObject({ line_alpha: 0.7 });
    expect(s(3)).toMatchObject({ line_alpha: 0.25, connect: "spline" });
    for (const i of [5, 6, 7, 8]) expect(s(i), CASES[i].name).not.toHaveProperty("line_alpha");
  });

  it("the canvas fades the line and keeps the symbols opaque", () => {
    expect(canvas(CASES[0].style)).toEqual({ line_opacity: 0.7, symbols_opaque: true });
    expect(canvas(CASES[1].style).symbols_opaque).toBe(true);
    expect(canvas(CASES[5].style).line_opacity).toBe(1);
    expect(canvas(CASES[8].style)).toEqual({ line_opacity: 1, symbols_opaque: true });
  });

  it("matches the committed wire fixture", () => {
    const want = fresh();
    if (process.env.LINE_ALPHA_FIXTURE_WRITE) writeFileSync(FIXTURE, `${JSON.stringify(want, null, 2)}\n`);
    expect(JSON.parse(readFileSync(FIXTURE, "utf-8"))).toEqual(JSON.parse(JSON.stringify(want)));
  });
});
