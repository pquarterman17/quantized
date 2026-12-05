// How large Origin draws each symbol shape beside the app's, at one symbol size (plan item 55, F-740 on).
// Origin's size is the side of its square; its circle, triangles, hexagon ... stand in other boxes (measured on
// Origin's own picture of every shape at one size, `docs/origin_re/specimens_w52.md` section 1, ledger F-740).
// The ratio is Origin's picture over the app's glyph at the same number, for the glyph's width and height taken
// together (their geometric mean), so an imported curve's size is converted ONCE, here, when its style is built:
// the canvas, the legend and every export read the converted `markerSize`, and a plot nobody imported from Origin
// never meets this table. An unknown shape (or none) keeps the size as Origin states it.
//
// Lazy: only `originCurveText` (the Origin apply) reads it. `tests/fixtures/wire/origin_symbol_ratio.json`
// (written by `originSymbolRatio.test.ts`) pins this table to the measured extents for a vitest and a pytest.

/** Shape name (`MarkerShape` or `MarkerKind`) -> Origin's size over the app's, at the same `markerSize`. */
export const ORIGIN_SYMBOL_RATIO: Readonly<Record<string, number>> = {
  square: 1,
  circle: 1.2,
  triangle: 1.25,
  downtriangle: 1.25,
  diamond: 1.04,
  plus: 1.13,
  cross: 0.95,
  star: 1.27, // Origin's kind 8, the asterisk
  hbar: 1.13,
  vbar: 1.13,
  lefttriangle: 1.25,
  righttriangle: 1.25,
  hexagon: 1.3,
  pentagon: 1.36,
  fivestar: 1.28,
};

/** The app's marker size for an imported symbol of `size` points and shape `symbol` (unchanged when the shape is not in the table). */
export function originSymbolSize(symbol: string | undefined, size: number): number {
  const k = symbol !== undefined && Object.hasOwn(ORIGIN_SYMBOL_RATIO, symbol) ? ORIGIN_SYMBOL_RATIO[symbol] : 1;
  return Math.round(size * k * 1000) / 1000;
}
