// Origin's other symbol shapes (plan item 55, C14), screen == export, pinned as a SHARED wire fixture
// (`tests/fixtures/wire/symbol_kinds.json`): the unit outlines, the fallback glyphs and, per style, the request the
// app sends. The Python twin (`calc/figure_symbol_kinds.py`, asserted by `tests/test_export_symbol_kinds.py`) must hold
// the same outlines and draw them as the marker of the exported line.
//
// Regenerate only after a DELIBERATE rule change:
//   SYMBOL_KINDS_FIXTURE_WRITE=1 npx vitest run src/lib/symbolKindsFixture.test.ts

import { readFileSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";

import { seriesPoints } from "./markers";
import { symbolPoints } from "./symbolDetails";

import { buildExportStyles, toWireSeriesStyles } from "./exportStyles";
import { KIND_FALLBACK, KIND_OUTLINE, isOpenKind, kindSubpath, validKind } from "./symbolGeometry";
import { seriesStyleFromExport } from "./graphFormat";
import { sanitizeExportSeriesStyles } from "./publicationStyles";
import { textSymbolSpec } from "./uplotTextSymbols";
import type { MarkerKind, SeriesStyle } from "./types";

const FIXTURE = join(dirname(fileURLToPath(import.meta.url)), "..", "..", "..", "tests", "fixtures", "wire", "symbol_kinds.json");
const KINDS = Object.keys(KIND_OUTLINE) as MarkerKind[];

const request = (style: SeriesStyle) => toWireSeriesStyles(buildExportStyles([0], { 0: style }), false)[0]!;

const fresh = () => ({
  rule: "One of Origin's other shapes is SeriesStyle.markerKind (wire marker_kind), beside a markerShape that holds the nearest older glyph. The outline is a unit polygon (radius 1 = half the size, y down on the canvas); the export flips y and draws it as the marker Path of the line. The two bars are open segments.",
  outline: KIND_OUTLINE,
  fallback: KIND_FALLBACK,
  open: KINDS.filter(isOpenKind),
  textLook: request({ marker: true, markerText: "A", markerTextColor: "#AA3311", markerTextBold: true, markerTextFont: "serif" }),
  requests: Object.fromEntries(KINDS.map((k) => [k, request({ marker: true, markerSize: 8, markerShape: KIND_FALLBACK[k], markerKind: k })])),
});

describe("Origin's other symbol shapes, screen == export (shared wire fixture)", () => {
  it("has the seven kinds, each with a closed polygon or a bar and an older fallback glyph", () => {
    expect(KINDS).toEqual(["hbar", "vbar", "lefttriangle", "righttriangle", "hexagon", "pentagon", "fivestar"]);
    for (const k of KINDS) {
      expect(KIND_OUTLINE[k].length).toBeGreaterThanOrEqual(isOpenKind(k) ? 2 : 3);
      expect(Math.max(...KIND_OUTLINE[k].flat().map(Math.abs))).toBeCloseTo(1, 6); // the size is the size a square of that size has
    }
    expect(KIND_OUTLINE.fivestar).toHaveLength(10);
    expect(kindSubpath("lefttriangle", 10, 20, 4)).toEqual([[6, 20], [14, 16], [14, 24]]);
  });

  it("a kind is read only when it is one of these", () => {
    for (const k of KINDS) expect(validKind(k)).toBe(true);
    for (const bad of ["star", "circle", "Hexagon", "", 3, null, ["hexagon"]]) expect(validKind(bad)).toBe(false);
  });

  it("the request carries the kind and the older glyph; a bad kind never travels", () => {
    expect(request({ marker: true, markerShape: "circle", markerKind: "hexagon" })).toMatchObject({ marker_shape: "circle", marker_kind: "hexagon" });
    expect(request({ marker: true, markerShape: "circle", markerKind: "bogus" as MarkerKind })).not.toHaveProperty("marker_kind");
    expect(request({ marker: true, markerShape: "square" })).not.toHaveProperty("marker_kind");
  });

  it("the canvas draws the outline at the symbol's size: a closed polygon filled in the series colour, or an open bar", () => {
    const calls: [string, number, number][] = [];
    const g = globalThis as unknown as { Path2D: unknown };
    const saved = g.Path2D;
    g.Path2D = class {
      moveTo(x: number, y: number) { calls.push(["m", x, y]); }
      lineTo(x: number, y: number) { calls.push(["l", x, y]); }
      closePath() { calls.push(["z", 0, 0]); }
    };
    const draw = (style: SeriesStyle) => {
      calls.length = 0;
      const pts = symbolPoints(seriesPoints(style, "Line", "#f00"), style, "#f00", (c) => c);
      const out = pts.paths!({ data: [[0, 10], [1, 1]], series: [{}, { scale: "y" }], valToPos: (v: number) => v } as never, 1, 1, 1, null)!;
      return { pts, out };
    };
    const tri = draw({ marker: true, markerSize: 8, markerKind: "lefttriangle", markerShape: "triangle" });
    expect(calls).toEqual([["m", 6, 1], ["l", 14, -3], ["l", 14, 5], ["z", 0, 0]]); // radius 4 round (10, 1)
    expect(tri.pts.fill).toBe("#f00");
    expect(tri.out.fill).not.toBeNull();
    expect(draw({ marker: true, markerSize: 8, markerKind: "pentagon", markerShape: "circle", markerFill: "hollow" }).pts.fill).toBe("transparent");
    const bar = draw({ marker: true, markerSize: 8, markerKind: "hbar", markerShape: "plus" });
    expect(calls).toEqual([["m", 6, 1], ["l", 14, 1]]);
    expect(bar.out.fill).toBeNull();
    g.Path2D = saved;
  });

  it("a plain marker is a FILLED circle of the size the export draws (one px over its edge)", () => {
    const pts = seriesPoints({ marker: true, markerSize: 5 }, "Line", "#f00");
    expect(pts).toMatchObject({ show: true, size: 6, fill: "#f00" });
    expect(seriesPoints({ marker: true, markerFill: "hollow" }, "Line", "#f00")).toMatchObject({ fill: "transparent" });
  });

  it("an edge width is the canvas stroke and the marker edge in points; a circle grows by it, as matplotlib draws it", () => {
    const pts = (style: SeriesStyle) => symbolPoints(seriesPoints(style, "Line", "#f00"), style, "#f00", (c) => c);
    expect(pts({ marker: true, markerSize: 6, markerEdgeWidth: 2 })).toMatchObject({ width: 2, size: 8 }); // circle: 6 + 2 across
    expect(pts({ marker: true, markerSize: 6, markerShape: "square", markerEdgeWidth: 2 })).toMatchObject({ width: 2, size: 6 }); // a path glyph: r stays, the stroke adds
    expect(pts({ marker: true, markerSize: 6 })).not.toHaveProperty("width"); // auto: today
    expect(pts({ marker: true, markerSize: 6, markerEdgeWidth: 0 })).toMatchObject({ width: 0 });
    expect(pts({ marker: true, markerEdgeWidth: 99 })).not.toHaveProperty("width"); // invalid: as if unset
    expect(request({ marker: true, markerEdgeWidth: 2.5 })).toMatchObject({ marker_edge_width: 2.5 });
    expect(request({ marker: true, markerEdgeWidth: 0 })).toMatchObject({ marker_edge_width: 0 });
    for (const bad of [-1, 21, NaN]) expect(request({ marker: true, markerEdgeWidth: bad })).not.toHaveProperty("marker_edge_width");
  });

  it("a text symbol's colour, bold and font family reach the canvas spec and the wire; bad values read as unset", () => {
    const st: SeriesStyle = { marker: true, markerText: "A", markerTextColor: "#AA3311", markerTextBold: true, markerTextFont: "serif" };
    expect(textSymbolSpec(st)).toMatchObject({ color: "#AA3311", bold: true, font: "serif" });
    expect(textSymbolSpec({ marker: true, markerText: "A" })).toMatchObject({ bold: false, font: "sans-serif" });
    expect(textSymbolSpec({ marker: true, markerText: "A", markerTextColor: "red", markerTextFont: "Comic" as never })?.color).toBeUndefined();
    expect(request(st)).toMatchObject({ marker_text: "A", marker_text_color: "#AA3311", marker_text_bold: true, marker_text_font: "serif" });
    const bad = request({ marker: true, markerText: "A", markerTextColor: "red", markerTextBold: false, markerTextFont: "Comic" as never });
    for (const k of ["marker_text_color", "marker_text_bold", "marker_text_font"]) expect(bad).not.toHaveProperty(k);
  });

  it("a saved publication style carries the looks as stored, and Copy format reads only the valid ones", () => {
    const saved = sanitizeExportSeriesStyles([{ marker: true, marker_kind: "bogus", marker_edge_width: 99, marker_text_color: "red", marker_text_bold: false, marker_text_font: "x" }])?.[0];
    const back = seriesStyleFromExport(saved as never) as SeriesStyle;
    for (const k of ["markerKind", "markerEdgeWidth", "markerTextColor", "markerTextBold", "markerTextFont"]) expect(back).not.toHaveProperty(k);
    const ok = seriesStyleFromExport(sanitizeExportSeriesStyles([{ marker: true, marker_kind: "hexagon", marker_edge_width: 2, marker_text_color: "#112233", marker_text_bold: true, marker_text_font: "serif" }])![0] as never);
    expect(ok).toMatchObject({ markerKind: "hexagon", markerEdgeWidth: 2, markerTextColor: "#112233", markerTextBold: true, markerTextFont: "serif" });
  });

  it("matches the committed wire fixture", () => {
    const want = fresh();
    if (process.env.SYMBOL_KINDS_FIXTURE_WRITE) writeFileSync(FIXTURE, `${JSON.stringify(want, null, 2)}\n`);
    expect(JSON.parse(readFileSync(FIXTURE, "utf-8"))).toEqual(JSON.parse(JSON.stringify(want)));
  });
});
