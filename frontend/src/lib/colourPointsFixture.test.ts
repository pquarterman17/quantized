// Coloured points beside the other features (wave 53, "colour points"), screen == export, as a SHARED wire fixture
// (`tests/fixtures/wire/colour_points.json`): per case the export request the app builds and what the canvas paints: every curve's fills, the
// diameter and glyph the user chose, the keys of the legend, and the legend swatch. `tests/test_export_colour_points.py` posts each request and
// checks matplotlib draws the same on the first and the second Y axis, with a colour bar that has its own room.
// Regenerate after a DELIBERATE change: COLOUR_POINTS_FIXTURE_WRITE=1 npx vitest run src/lib/colourPointsFixture.test.ts

import { readFileSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { beforeAll, describe, expect, it } from "vitest";

import { buildColorByColumns, colorScaleLegendEntries, colorScatterFill } from "./colorscatter";
import { chosenLook, topColour } from "./colorSwatch";
import { createFigureDocument } from "./figureDocument";
import { buildFigureSpecFromDocument } from "./figureSpec";
import { loadMarks, marks } from "./marksLoader";
import { withRowStates } from "./rowStyleSpecs";
import { defaultPlotView, type PlotView } from "./plotview";
import type { Dataset, SeriesStyle } from "./types";

const FIXTURE = join(dirname(fileURLToPath(import.meta.url)), "..", "..", "..", "tests", "fixtures", "wire", "colour_points.json");
const X = Array.from({ length: 8 }, (_, i) => i);
const Z = [0, 1, 2, 3, 4, 5, 6, 7];
const ds: Dataset = {
  id: "d1", name: "points",
  data: { time: X, values: X.map((x) => [x, 10 - x, Z[x] * 0.5, x * x]), labels: ["A", "B", "Z1", "Z2"], units: ["", "", "T", "K"], metadata: {} },
  rowStyle: { color: ["", "", "#d62728", "", "", "#2ca02c", "", ""], marker: ["", "", "square", "", "", "triangle", "", ""], size: ["", "", "12", "", "", "9", "", ""] },
};
const scale1 = { palette: { name: "plasma" }, min: 0, max: 4, levels: 4, bar: { title: "field" } };
const scale2 = { palette: { name: "coolwarm", over: "#00c000" }, bar: { title: "temperature" } };

interface Case { name: string; view: Partial<PlotView>; styles: Record<number, SeriesStyle> }
const CASES: Case[] = [
  { name: "colour by on the second Y axis", view: { yKeys: [0, 1], y2Keys: [1] }, styles: { 1: { colorBy: 2, colorScale: scale1 } } },
  { name: "the same with a colour bar and a plain curve on the first axis", view: { yKeys: [0, 1], y2Keys: [1] }, styles: { 1: { colorBy: 2 } } },
  { name: "two coloured curves, one on each axis, two scales", view: { yKeys: [0, 1], y2Keys: [1] }, styles: { 0: { colorBy: 3, colorScale: scale2 }, 1: { colorBy: 2, colorScale: scale1 } } },
  { name: "a square of size 9", view: { yKeys: [0] }, styles: { 0: { colorBy: 2, marker: true, markerShape: "square", markerSize: 9 } } },
  { name: "an open triangle", view: { yKeys: [0] }, styles: { 0: { colorBy: 2, colorScale: scale1, marker: true, markerShape: "triangle", markerSize: 8, markerFill: "hollow" } } },
  { name: "a coloured curve with an offset, on the second axis, sized by a column", view: { yKeys: [0, 1], y2Keys: [1] }, styles: { 1: { colorBy: 2, colorScale: scale1, sizeBy: 3, yOffset: 3 } } },
  { name: "a row's own colour, shape and size on the second axis", view: { yKeys: [0, 1], y2Keys: [1] }, styles: { 1: { marker: true, rowStates: true } } },
  { name: "a coloured curve nobody gave a size or a shape", view: { yKeys: [0] }, styles: { 0: { colorBy: 2 } } },
];
const viewOf = (c: Case): PlotView => ({ ...defaultPlotView(), ...c.view, seriesStyles: c.styles });
beforeAll(async () => { await loadMarks(); });

const hex = (css: string) => `#${(css.match(/\d+/g) ?? []).map((n) => Number(n).toString(16).padStart(2, "0")).join("")}`;
function canvas(c: Case) {
  const view = viewOf(c);
  const plotted = view.yKeys ?? [];
  const cols = withRowStates(marks()!.withSizes(buildColorByColumns(ds.data, plotted, c.styles), ds.data, plotted, c.styles), ds, plotted, c.styles);
  const curves = plotted.flatMap((ch, p) => {
    const spec = cols.get(p + 1);
    if (!spec) return [];
    return [{ channel: ch, fills: X.map((_, i) => { const f = colorScatterFill(spec, i); return f === null ? null : hex(f); }), px: spec.px ?? null, shape: spec.shape ?? null, rows: spec.flat ? X.flatMap((_, i) => (spec.fills?.[i] || spec.shapes?.[i] || (spec.diam && spec.diam[i] !== 4) ? [{ row: i, fill: spec.fills?.[i] ?? null, shape: spec.shapes?.[i] ?? null, diam: spec.diam?.[i] ?? null }] : [])) : null, hollow: !!spec.hollow, swatch: chosenLook(c.styles[ch]) ? topColour(c.styles[ch]) : null }];
  });
  return { curves, keys: colorScaleLegendEntries(ds.data, cols).length };
}
const request = (c: Case) => buildFigureSpecFromDocument(createFigureDocument({ id: "w1", name: "A", datasetId: "d1", view: viewOf(c) }), ds, "points", { fmt: "svg" });
const fresh = () => ({ cases: CASES.map((c) => ({ name: c.name, request: request(c), canvas: canvas(c) })) });

describe("coloured points, screen == export (shared wire fixture)", () => {
  it("the chosen size and shape reach the canvas, and an unsized curve keeps its default disc", () => {
    const sq = canvas(CASES[3]).curves[0];
    expect(sq).toMatchObject({ px: 9, shape: "square", hollow: false });
    expect(canvas(CASES[4]).curves[0]).toMatchObject({ px: 8, shape: "triangle", hollow: true });
    expect(canvas(CASES[7]).curves[0]).toMatchObject({ px: null, shape: null, swatch: null });
  });

  it("the legend: one key per distinct scale, and the swatch is the glyph in the top colour", () => {
    expect(canvas(CASES[2]).keys).toBe(2);
    expect(canvas(CASES[0]).keys).toBe(1);
    expect(canvas(CASES[3]).curves[0].swatch).toBe("rgb(253, 231, 37)"); // viridis' top, as `#fde725` in the export
  });

  it("a row's own look on the second axis: the canvas rows are the export's row arrays", () => {
    const [curve] = canvas(CASES[6]).curves;
    expect(curve.rows).toEqual([{ row: 2, fill: "#d62728", shape: "square", diam: 12 }, { row: 5, fill: "#2ca02c", shape: "triangle", diam: 9 }]);
    const w = request(CASES[6]).series_styles?.[1] as { row_colors: (string | null)[]; row_sizes: (number | null)[] };
    expect(w.row_colors[2]).toBe("#d62728");
    expect(w.row_sizes[5]).toBe(9);
  });

  it("the request carries the scale and the size for a curve on the second axis", () => {
    const s = request(CASES[0]).series_styles?.[1] as Record<string, unknown>;
    expect(s.color_by).toBe(2);
    expect(s.color_scale).toMatchObject({ levels: 4 });
  });

  it("matches the committed wire fixture", () => {
    const want = fresh();
    if (process.env.COLOUR_POINTS_FIXTURE_WRITE) writeFileSync(FIXTURE, `${JSON.stringify(want, null, 2)}\n`);
    expect(JSON.parse(readFileSync(FIXTURE, "utf-8"))).toEqual(JSON.parse(JSON.stringify(want)));
  });
});
