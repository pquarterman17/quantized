// "Format this point" (wave 53), screen == export, as a SHARED wire fixture (`tests/fixtures/wire/point_format.json`): from ONE row style the
// canvas' per-row fill, glyph and diameter (`rowStyleSpecs.withRowStates`, the painter's own inputs) and the real export request (kept rows,
// the excluded row pruned). `tests/test_export_point_format.py` posts the request and reads every drawn point back.
// Regenerate after a DELIBERATE change: POINT_FORMAT_FIXTURE_WRITE=1 npx vitest run src/lib/pointFormatFixture.test.ts

import { readFileSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";

import type { ColorScatterSpec } from "./colorscatter";
import { buildFigureSpec } from "./figureSpec";
import { defaultPlotView } from "./plotview";
import { withRowStates } from "./rowStyleSpecs";
import type { Dataset, SeriesStyle } from "./types";

const FIXTURE = join(dirname(fileURLToPath(import.meta.url)), "../../../tests/fixtures/wire/point_format.json");
const SERIES = "#336699";
const ds: Dataset = {
  id: "pf", name: "points.csv",
  data: { time: [0, 1, 2, 3, 4, 5], values: [[1], [2], [3], [4], [5], [6]], labels: ["Y"], units: [""], metadata: {} },
  excludedRows: [5],
  rowStyle: { color: ["", "#d62728", "", "", "#1f77b4", ""], marker: ["", "square", "", "", "star", ""], size: ["", "", "12", "", "6", ""] },
};
const styles = (extra: SeriesStyle = {}): Record<number, SeriesStyle> => ({ 0: { color: SERIES, rowStates: true, ...extra } });
const request = (d: Dataset, s: Record<number, SeriesStyle>) =>
  buildFigureSpec(() => ({}) as never, d, "points", { fmt: "svg", style: "default", dpi: 100, title: "", xLabel: "", yLabel: "" }, {}, { ...defaultPlotView(), yKeys: [0], seriesStyles: s });
const KEPT = [0, 1, 2, 3, 4];

describe("a formatted point, screen == export", () => {
  it("the canvas' per-row fill, glyph and diameter are the export's row arrays over the kept rows", () => {
    const spec = withRowStates(new Map(), ds, [0], styles()).get(1) as ColorScatterSpec;
    const wire = request(ds, styles()).series_styles?.[0] as { row_colors: (string | null)[]; row_markers: (string | null)[]; row_sizes: (number | null)[] };
    expect(wire.row_colors).toEqual(KEPT.map((r) => spec.fills![r]));
    expect(wire.row_colors).toEqual([null, "#d62728", null, null, "#1f77b4"]);
    expect(wire.row_markers).toEqual([null, "square", null, null, "star"]);
    expect(wire.row_sizes).toEqual([null, null, 12, null, 6]);
    expect(KEPT.map((r) => spec.diam![r])).toEqual([4, 4, 12, 4, 6]); // an unformatted row keeps the export's 4 pt
    expect(KEPT.map((r) => spec.shapes![r])).toEqual([null, "square", null, null, "star"]);
  });

  it("matches the committed wire fixture", () => {
    const spec = withRowStates(new Map(), ds, [0], styles()).get(1) as ColorScatterSpec;
    const current = JSON.parse(JSON.stringify({ request: request(ds, styles()), screen: { diam: KEPT.map((r) => spec.diam![r]) } }));
    if (process.env.POINT_FORMAT_FIXTURE_WRITE === "1") writeFileSync(FIXTURE, `${JSON.stringify(current, null, 2)}\n`);
    expect(current).toEqual(JSON.parse(readFileSync(FIXTURE, "utf-8")));
  });

  it("a dataset with no sizes is drawn as before: same specs, no row_sizes", () => {
    const plain = { ...ds, rowStyle: { color: ds.rowStyle!.color, marker: ds.rowStyle!.marker } };
    const spec = withRowStates(new Map(), plain, [0], styles()).get(1) as ColorScatterSpec;
    expect(spec.diam).toBeUndefined();
    expect(request(plain, styles()).series_styles?.[0]).not.toHaveProperty("row_sizes");
  });
});
