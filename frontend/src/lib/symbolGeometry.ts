// The shapes Origin draws beyond the app's first eight (plan item 55, audit C14), in ONE module: the unit
// outlines the canvas paths, the legend swatch and the export (its Python twin `calc/figure_symbol_kinds.py`,
// which builds the matplotlib `Path` marker from the same numbers) all read. `tests/fixtures/wire/symbol_kinds.json`
// (written by `symbolKindsFixture.test.ts`) pins both sides to them.
//
// Names and pictures: `docs/origin_re/specimens_w52.md` section 1 (Origin's own contact sheet): kind 9 a short
// horizontal bar, 10 a vertical bar, 15 and 16 a triangle pointing left / right, 17 a hexagon (a corner up),
// 18 a five-point star, 19 a pentagon (a corner up). Radius 1 is half the symbol size (as a square's half side);
// y grows DOWN, as on the canvas.
//
// FORWARD COMPATIBILITY: `SeriesStyle.markerKind` is a NEW key beside `markerShape`, which always holds the nearest
// older shape (`KIND_FALLBACK`). v0.46.0 reads no `markerKind` and draws that fallback glyph (checked by hand against
// `git show v0.46.0:frontend/src/lib/markers.ts`: an UNKNOWN `markerShape` draws no glyph there, so the new names
// must not travel in `markerShape`). SAFE-DROP; never gated.
//
// Lazy: part of the marks chunk (`marksImpl`).

import type { MarkerKind, MarkerShape } from "./seriesStyleTypes";
import { validKind } from "./symbolSanitize";

export { validKind };

const r6 = (v: number) => Math.round(v * 1e6) / 1e6;
/** A regular polygon of `n` corners on the unit circle, the first one straight up. */
const polygon = (n: number): [number, number][] =>
  Array.from({ length: n }, (_, k) => [r6(Math.cos(-Math.PI / 2 + (2 * Math.PI * k) / n)), r6(Math.sin(-Math.PI / 2 + (2 * Math.PI * k) / n))]);
/** A five-point star: outer corners on the unit circle, inner ones at the regular pentagram's ratio. */
const STAR_INNER = 0.381966;
const star = (): [number, number][] =>
  Array.from({ length: 10 }, (_, k) => {
    const rad = k % 2 ? STAR_INNER : 1;
    const a = -Math.PI / 2 + (Math.PI * k) / 5;
    return [r6(rad * Math.cos(a)), r6(rad * Math.sin(a))];
  });

/** One outline per kind: closed polygons, except the two bars, which are open line segments. */
export const KIND_OUTLINE: Record<MarkerKind, [number, number][]> = {
  hbar: [[-1, 0], [1, 0]],
  vbar: [[0, -1], [0, 1]],
  lefttriangle: [[-1, 0], [1, -1], [1, 1]],
  righttriangle: [[1, 0], [-1, -1], [-1, 1]],
  hexagon: polygon(6),
  pentagon: polygon(5),
  fivestar: star(),
};

/** The older shape an app without these kinds draws for each one (stored in `markerShape` beside `markerKind`). */
export const KIND_FALLBACK: Record<MarkerKind, MarkerShape> = {
  hbar: "plus", vbar: "plus", lefttriangle: "triangle", righttriangle: "triangle", hexagon: "circle", pentagon: "circle", fivestar: "star",
};

export const KIND_NAMES: Record<MarkerKind, string> = {
  hbar: "Horizontal bar", vbar: "Vertical bar", lefttriangle: "Triangle (left)", righttriangle: "Triangle (right)",
  hexagon: "Hexagon", pentagon: "Pentagon", fivestar: "Star",
};

/** The bars are line segments: stroked only, never filled. */
export const isOpenKind = (k: MarkerKind): boolean => k === "hbar" || k === "vbar";

/** The outline of `kind` centred at (cx, cy) with radius r. */
export const kindSubpath = (kind: MarkerKind, cx: number, cy: number, r: number): [number, number][] =>
  KIND_OUTLINE[kind].map(([x, y]) => [cx + x * r, cy + y * r]);
