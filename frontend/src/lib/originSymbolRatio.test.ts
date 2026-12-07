// Origin draws its circle, triangles, hexagon ... in other boxes than its square at one symbol size (plan item 55,
// ledger F-740). An IMPORTED curve's size is converted once (`originCurveSeriesStyle`); the canvas and the export read
// that one `markerSize`. `tests/fixtures/wire/origin_symbol_ratio.json` holds Origin's own extents (measured on its
// picture of each shape at one size), the app's glyph extents and the converted sizes; the pytest of the export loads
// the same file.
//
// Regenerate only after a DELIBERATE rule change:
//   ORIGIN_SYMBOL_RATIO_FIXTURE_WRITE=1 npx vitest run src/lib/originSymbolRatio.test.ts

import { readdirSync, readFileSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";

import { markerSubpaths } from "./markers";
import { originCurveSeriesStyle } from "./originCurveText";
import { ORIGIN_SYMBOL_RATIO, originSymbolSize } from "./originSymbolRatio";
import { KIND_OUTLINE, kindSubpath } from "./symbolGeometry";
import type { MarkerKind, MarkerShape } from "./types";

const FIXTURE = join(dirname(fileURLToPath(import.meta.url)), "..", "..", "..", "tests", "fixtures", "wire", "origin_symbol_ratio.json");

/** Origin's own picture of each shape at one size (`specimens_w52` section 1, the contact sheet): width and height of
 *  the drawn glyph in pixels, edge included, sub-pixel from the anti-aliasing; its square is 15 px. */
const SQUARE_PX = 15;
const ORIGIN_PX: Record<string, [number, number]> = {
  square: [15, 15], circle: [18.13, 18], triangle: [20, 17.53], downtriangle: [20.25, 17.75], diamond: [22.03, 22.06],
  plus: [17, 17], cross: [14.37, 14.25], star: [19.03, 19.06], hbar: [17, 1], vbar: [1, 17],
  lefttriangle: [17.72, 19.97], righttriangle: [17.72, 19.94], hexagon: [17, 19.5], pentagon: [19.41, 18.35], fivestar: [18.5, 17.13],
};

type Pts = readonly (readonly [number, number])[][];
const r6 = (v: number) => Math.round(v * 1e6) / 1e6;
function extent(points: Pts): [number, number] {
  const flat = points.flat();
  const xs = flat.map((p) => p[0]);
  const ys = flat.map((p) => p[1]);
  return [r6(Math.max(...xs) - Math.min(...xs)), r6(Math.max(...ys) - Math.min(...ys))];
}
const OLD: MarkerShape[] = ["square", "triangle", "downtriangle", "diamond", "plus", "cross", "star"];
const OURS: Record<string, [number, number]> = {
  circle: [1, 1],
  ...Object.fromEntries(OLD.map((s) => [s, extent(markerSubpaths(s, 0, 0, 0.5))])),
  ...Object.fromEntries((Object.keys(KIND_OUTLINE) as MarkerKind[]).map((k) => [k, extent([kindSubpath(k, 0, 0, 0.5)])])),
};
/** One number for a glyph's width and height: their geometric mean, the longer side for a bar (a line has no height). */
const bulk = ([w, h]: [number, number]) => (Math.min(w, h) < 0.2 * Math.max(w, h) ? Math.max(w, h) : Math.sqrt(w * h));

const CASES = Object.keys(ORIGIN_SYMBOL_RATIO).map((symbol) => {
  const cur = originCurveSeriesStyle({ style: "scatter", symbol, symbolSize: 10 } as never);
  return { symbol, symbolSize: 10, markerSize: cur?.markerSize, originPt: cur?.originPt?.markerSize };
});

const fresh = () => ({
  rule: "An imported Origin curve's symbol size is Origin's size times the ratio of its shape: Origin's picture of the shape over the app's glyph at the same number (geometric mean of width and height, the longer side for a bar). originPx are measured on Origin's picture (its square is squarePx); ours are the app's glyph extents over the size. The canvas and the export read the converted markerSize, so a plot that did not come from Origin is drawn as before.",
  squarePx: SQUARE_PX,
  originPx: ORIGIN_PX,
  ours: OURS,
  ratio: ORIGIN_SYMBOL_RATIO,
  cases: CASES,
});

describe("Origin's symbol sizes (shared wire fixture)", () => {
  it("every ratio is Origin's picture over the app's glyph, within 2 percent", () => {
    expect(Object.keys(ORIGIN_SYMBOL_RATIO).sort()).toEqual(Object.keys(ORIGIN_PX).sort());
    for (const [s, px] of Object.entries(ORIGIN_PX)) {
      const want = bulk([px[0] / SQUARE_PX, px[1] / SQUARE_PX]) / bulk(OURS[s]!);
      expect(Math.abs(ORIGIN_SYMBOL_RATIO[s]! - want), s).toBeLessThan(0.02);
    }
  });

  it("the circle is 1.2 times a square, and the triangles about 1.25 (Origin's equilateral one is wider than tall)", () => {
    expect(ORIGIN_SYMBOL_RATIO.square).toBe(1);
    expect(ORIGIN_SYMBOL_RATIO.circle).toBe(1.2);
    expect(ORIGIN_SYMBOL_RATIO.triangle).toBe(1.25);
  });

  it("an imported curve takes the converted size in the style and in the size Origin's page scale starts from", () => {
    expect(originCurveSeriesStyle({ style: "scatter", symbol: "circle", symbolSize: 10 } as never)).toMatchObject({ markerSize: 12, originPt: { markerSize: 12 } });
    expect(originCurveSeriesStyle({ style: "line_symbol", symbol: "square", symbolSize: 10 } as never)).toMatchObject({ markerSize: 10, originPt: { markerSize: 10 } });
    expect(originCurveSeriesStyle({ style: "scatter", symbol: "hexagon", symbolSize: 10 } as never)).toMatchObject({ markerSize: 13, markerKind: "hexagon" });
    for (const c of CASES) expect(c.originPt).toBe(c.markerSize);
  });

  it("an unknown or missing shape keeps Origin's size (fail closed)", () => {
    expect(originSymbolSize(undefined, 9)).toBe(9);
    expect(originSymbolSize("sphere", 9)).toBe(9);
    expect(originSymbolSize("toString", 9)).toBe(9);
    expect(originSymbolSize("constructor", 9)).toBe(9);
    expect(originCurveSeriesStyle({ style: "scatter", symbolSize: 10 } as never)).toMatchObject({ markerSize: 10 });
  });

  it("only the Origin apply reads the table: a size typed in the app, a template or a saved plot never meets it", () => {
    const dir = dirname(fileURLToPath(import.meta.url));
    const readers = readdirSync(dir).filter((f) => /\.(ts|tsx)$/.test(f) && !/\.test\./.test(f) && /originSymbolRatio/.test(readFileSync(join(dir, f), "utf-8")));
    expect(readers.sort()).toEqual(["originCurveText.ts", "originSymbolPopup.ts", "originSymbolRatio.ts"]);
  });

  it("matches the committed wire fixture", () => {
    const want = fresh();
    if (process.env.ORIGIN_SYMBOL_RATIO_FIXTURE_WRITE) writeFileSync(FIXTURE, `${JSON.stringify(want, null, 2)}\n`);
    expect(JSON.parse(readFileSync(FIXTURE, "utf-8"))).toEqual(JSON.parse(JSON.stringify(want)));
  });
});
