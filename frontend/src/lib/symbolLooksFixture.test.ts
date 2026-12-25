// What a closed symbol shows inside and the jitter (plan item 55, C16 and C26), screen == export, pinned as a SHARED wire fixture
// (`tests/fixtures/wire/symbol_looks.json`): the jitter number of the first rows (the same hash on both sides), the accepted insides and
// the request the app sends. The Python twin (`calc/figure_symbol_look.py`, `tests/test_export_symbol_look.py`) must give the same numbers
// and draw the layers.
//
// Regenerate only after a DELIBERATE rule change:
//   SYMBOL_LOOKS_FIXTURE_WRITE=1 npx vitest run src/lib/symbolLooksFixture.test.ts

import { readFileSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";

import { buildExportStyles, toWireSeriesStyles } from "./exportStyles";
import { seriesStyleFromExport } from "./graphFormat";
import { validInterior, validJitter } from "./symbolLook";
import { jitterUnit } from "./symbolPainter";
import type { SeriesStyle } from "./types";

const FIXTURE = join(dirname(fileURLToPath(import.meta.url)), "..", "..", "..", "tests", "fixtures", "wire", "symbol_looks.json");
const INSIDES = ["dot", "smalldot", "plus", "cross", "hline", "vline", "halfleft", "halfright", "halftop", "halfbottom"];
const rows = [0, 1, 2, 3, 4, 5, 6, 7, 100, 9999];
const round = (v: number) => Math.round(v * 1e9) / 1e9;
const request = (style: SeriesStyle) => toWireSeriesStyles(buildExportStyles([0], { 0: style }), false)[0]!;

const fresh = () => ({
  rule: "A closed symbol may show an inside (dot, plus, cross, a line across, half in the other colour: the named half is the FILL colour, the other the edge colour) and every symbol may jitter by a seeded random share of the plot (jitter_x, jitter_y, 0 to 0.25 of its width / height). The row's number is the same integer hash on both sides.",
  insides: INSIDES,
  jitter: { rows, x: rows.map((i) => round(jitterUnit(i, 1))), y: rows.map((i) => round(jitterUnit(i, 2))) },
  request: request({ marker: true, markerShape: "square", markerSize: 10, markerInterior: "halfleft", markerEdge: "#000000", markerFillColor: "#ffaa00", jitterX: 0.05, jitterY: 0.02 }),
});

describe("symbol insides and jitter, screen == export (shared wire fixture)", () => {
  it("accepts the ten insides and the jitters of 0 to 0.25, nothing else", () => {
    for (const v of INSIDES) expect(validInterior(v)).toBe(true);
    for (const bad of ["", "solid", "open", "half", "Plus", 1, null, ["plus"]]) expect(validInterior(bad)).toBe(false);
    for (const v of [0, 0.05, 0.25]) expect(validJitter(v)).toBe(true);
    for (const bad of [-0.01, 0.26, NaN, "0.1", null]) expect(validJitter(bad)).toBe(false);
  });

  it("the request carries a valid inside and jitter, drops a bad one, and Copy format reads only the valid ones", () => {
    expect(request({ marker: true, markerInterior: "plus", jitterX: 0.1 })).toMatchObject({ marker_interior: "plus", jitter_x: 0.1 });
    const bad = request({ marker: true, markerInterior: "bogus" as never, jitterX: 5, jitterY: -1 });
    for (const k of ["marker_interior", "jitter_x", "jitter_y"]) expect(bad).not.toHaveProperty(k);
    expect(seriesStyleFromExport({ marker: true, marker_interior: "cross", jitter_y: 0.2 } as never)).toMatchObject({ markerInterior: "cross", jitterY: 0.2 });
    expect(seriesStyleFromExport({ marker: true, marker_interior: "nope", jitter_y: 9 } as never)).not.toHaveProperty("markerInterior");
  });

  it("matches the committed wire fixture", () => {
    const want = fresh();
    if (process.env.SYMBOL_LOOKS_FIXTURE_WRITE) writeFileSync(FIXTURE, `${JSON.stringify(want, null, 2)}\n`);
    expect(JSON.parse(readFileSync(FIXTURE, "utf-8"))).toEqual(JSON.parse(JSON.stringify(want)));
  });
});
