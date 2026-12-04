// Colour by column with its own scale (wave 53), screen == export, as a SHARED wire fixture (`tests/fixtures/wire/color_scale.json`): the
// fill the canvas paints for every row (the real series builder and the one painter rule), the colour key's entry, and the export request.
// `tests/test_export_color_scale.py` posts each request and checks matplotlib draws the same fills and the same key.
// Regenerate after a DELIBERATE change: COLOR_SCALE_FIXTURE_WRITE=1 npx vitest run src/lib/colorScaleFixture.test.ts

import { readFileSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { beforeAll, describe, expect, it } from "vitest";

import { buildColorByColumns, colorScaleLegendEntries, colorScatterFill } from "./colorscatter";
import { createFigureDocument } from "./figureDocument";
import { buildFigureSpecFromDocument } from "./figureSpec";
import { loadMarks, marks } from "./marksLoader";
import { defaultPlotView, type PlotView } from "./plotview";
import type { Dataset, SeriesStyle } from "./types";

const FIXTURE = join(dirname(fileURLToPath(import.meta.url)), "..", "..", "..", "tests", "fixtures", "wire", "color_scale.json");
const X = [0, 1, 2, 3, 4, 5, 6, 7, 8, 9];
const Z = [-2, 0, 1, 2.5, 5, 7.5, 9, 10, 12, NaN];
const ds: Dataset = {
  id: "d1", name: "scale",
  data: { time: X, values: X.map((x, i) => [x * 2, Z[i]]), labels: ["y", "z"], units: ["", "K"], metadata: {} },
};

interface Case { name: string; style: SeriesStyle }
const CASES: Case[] = [
  { name: "a reversed palette over a fixed range, colours under and over it", style: { colorBy: 1, colorScale: { palette: { name: "plasma", reverse: true, under: "#0000ff", over: "#ff0000" }, min: 0, max: 10 } } },
  { name: "four levels of the user's own stops, a title", style: { colorBy: 1, colorScale: { palette: { stops: [{ at: 0, color: "#112233" }, { at: 0.4, color: "#88aa00" }, { at: 1, color: "#ffeecc" }] }, levels: 4, bar: { title: "Temperature" } } } },
  { name: "a diverging palette centred on 2.5 with eight levels", style: { colorBy: 1, colorScale: { palette: { name: "rdbu", centre: 2.5 }, levels: 8 } } },
  { name: "a colour for the missing value and the key hidden", style: { colorBy: 1, colorScale: { palette: { name: "coolwarm", bad: "#808080" }, bar: { show: false } } } },
];
const view = (c: Case): PlotView => ({ ...defaultPlotView(), yKeys: [0], seriesStyles: { 0: c.style } });
beforeAll(async () => { await loadMarks(); });

const hex = (css: string) => `#${(css.match(/\d+/g) ?? []).map((n) => Number(n).toString(16).padStart(2, "0")).join("")}`;
function canvas(c: Case) {
  const base = buildColorByColumns(ds.data, [0], { 0: c.style });
  const cols = marks()!.withSizes(base, ds.data, [0], { 0: c.style });
  const spec = cols.get(1)!;
  return {
    fills: X.map((_, i) => { const f = colorScatterFill(spec, i); return f === null ? null : hex(f); }),
    key: colorScaleLegendEntries(ds.data, cols).map((e) => ({ label: e.label, lo: e.lo, hi: e.hi, css: e.scale?.css })),
  };
}
const request = (c: Case) => buildFigureSpecFromDocument(createFigureDocument({ id: "w1", name: "A", datasetId: "d1", view: view(c) }), ds, "scale", { fmt: "svg" });
const fresh = () => ({ cases: CASES.map((c) => ({ name: c.name, request: request(c), canvas: canvas(c) })) });

describe("colour scale, screen == export (shared wire fixture)", () => {
  it("the fixed range, the colours beyond it and the missing colour decide each row", () => {
    const [a, b, , m] = CASES.map(canvas);
    expect(a.fills[0]).toBe("#0000ff"); // -2 is under 0
    expect(a.fills[8]).toBe("#ff0000"); // 12 is over 10
    expect(a.fills[9]).toBeNull(); // missing, no colour: not drawn
    expect(a.key).toHaveLength(1);
    expect(a.key[0]).toMatchObject({ lo: 0, hi: 10 });
    expect(new Set(b.fills.filter(Boolean)).size).toBeLessThanOrEqual(4); // four levels, four colours
    expect(b.key[0].label).toBe("Temperature");
    expect(m.fills[9]).toBe("#808080");
    expect(m.key).toHaveLength(0); // the key is hidden
  });

  it("the request carries the choices, not a colour per row", () => {
    const s = request(CASES[1]).series_styles?.[0] as Record<string, unknown>;
    expect(s.color_by).toBe(1);
    expect(s.color_scale).toMatchObject({ levels: 4, title: "Temperature" });
    expect((s.color_scale as { stops: string[] }).stops).toHaveLength(33);
  });

  it("a series without a scale is drawn by the older named-colormap rule", () => {
    const base = buildColorByColumns(ds.data, [0], { 0: { colorBy: 1 } });
    const cols = marks()!.withSizes(base, ds.data, [0], { 0: { colorBy: 1 } });
    expect(cols.get(1)!.scale).toBeUndefined();
    expect(request({ name: "", style: { colorBy: 1 } }).series_styles?.[0]).not.toHaveProperty("color_scale");
  });

  it("matches the committed wire fixture", () => {
    const want = fresh();
    if (process.env.COLOR_SCALE_FIXTURE_WRITE) writeFileSync(FIXTURE, `${JSON.stringify(want, null, 2)}\n`);
    expect(JSON.parse(readFileSync(FIXTURE, "utf-8"))).toEqual(JSON.parse(JSON.stringify(want)));
  });
});
