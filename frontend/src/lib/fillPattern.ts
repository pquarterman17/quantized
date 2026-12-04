// Fill patterns of bars and areas on the canvas (wave 50, `bar-looks`): the ONE module that tiles a pattern. Lazy: it rides the marks
// chunk (`marksImpl`), so a plot with no pattern pays nothing. The export side is `calc/figure_patterns.py`; the two share the
// vocabulary, the gap table and the hatch characters through `tests/fixtures/wire/bar_look.json`, which both test files read.
//
// A pattern is drawn in `patternColor` with lines `patternWidth` points wide, `patternGap` points apart along an axis. matplotlib's
// hatch tiles a one-inch square whose character count is its density, so the gap an export can carry is 12 / n points (n = 1..6);
// the canvas rounds the gap to that table too, so the figure and its export tile at the same spacing. Sizes are points read as CSS
// pixels, like every width on the canvas ("screen px read as pt"), times the device pixel ratio the tile is drawn at.

import type { FillPattern } from "./seriesStyleTypes";

export const FILL_PATTERNS: readonly FillPattern[] = ["none", "forward", "backward", "cross", "horizontal", "vertical", "grid", "dots"];

/** The patterns a user can pick: every name but "none". */
export const DRAWN_PATTERNS = FILL_PATTERNS.slice(1);

export const PATTERN_TILE_PT = 12;
export const MIN_PATTERN_GAP = 2;
export const MAX_PATTERN_GAP = PATTERN_TILE_PT;
export const DEFAULT_PATTERN_GAP = 12; // measured on Origin's own pictures: about 11.6 pt between stripes (F-660)
export const DEFAULT_PATTERN_WIDTH = 0.75;
export const MAX_PATTERN_WIDTH = 20;

/** The number of hatch characters (1..6) that gives `gap` points: `calc.figure_patterns.snap_gap`, half rounded up on both sides. */
export function snapGap(gap: number | undefined): number {
  const g = typeof gap === "number" && Number.isFinite(gap) ? Math.min(MAX_PATTERN_GAP, Math.max(MIN_PATTERN_GAP, gap)) : DEFAULT_PATTERN_GAP;
  return Math.max(1, Math.min(6, Math.floor(PATTERN_TILE_PT / g + 0.5)));
}

/** The gap in points the export (and so the canvas) really draws for a requested one. */
export const snappedGap = (gap: number | undefined): number => PATTERN_TILE_PT / snapGap(gap);

export interface TileSpec {
  pattern: Exclude<FillPattern, "none">;
  /** Requested gap, points. */
  gap?: number;
  /** Line width, points. */
  width: number;
  /** Colour of the lines (any CSS colour the canvas takes). */
  color: string;
  /** Colour under the lines, or null for none. */
  background: string | null;
  /** Device pixels per point. */
  scale: number;
}

/** The radius of a dot, points: matplotlib's small circle (a tenth of the gap) with the pattern line around it. */
export const dotRadius = (gap: number | undefined, width: number): number => Math.max(0.6, snappedGap(gap) / 10 + width / 2);

/** The tile of `spec` on a canvas of its own, `snappedGap * scale` device pixels square (at least 4). Dots take a tile of two rows and
 *  two columns: matplotlib shifts every other row by half a gap. */
export function patternTile(spec: TileSpec): HTMLCanvasElement {
  const p = spec.pattern;
  const size = Math.max(4, Math.round(snappedGap(spec.gap) * spec.scale)) * (p === "dots" ? 2 : 1);
  const tile = document.createElement("canvas");
  tile.width = size;
  tile.height = size;
  const ctx = tile.getContext("2d");
  if (!ctx) return tile;
  if (spec.background) {
    ctx.fillStyle = spec.background;
    ctx.fillRect(0, 0, size, size);
  }
  ctx.strokeStyle = spec.color;
  ctx.fillStyle = spec.color;
  ctx.lineWidth = Math.max(0.5, spec.width * spec.scale);
  ctx.beginPath();
  const diagonal = (back: boolean): void => {
    for (const c of [0, size, 2 * size]) {
      // A 45 degree line every `size` along an axis; three of them cover the tile and its wrap, so tiles join seamlessly.
      ctx.moveTo(back ? size - c : c, 0);
      ctx.lineTo(back ? size - c + size : c - size, size);
    }
  };
  if (p === "forward" || p === "cross") diagonal(false);
  if (p === "backward" || p === "cross") diagonal(true);
  if (p === "horizontal" || p === "grid") {
    ctx.moveTo(0, size / 2);
    ctx.lineTo(size, size / 2);
  }
  if (p === "vertical" || p === "grid") {
    ctx.moveTo(size / 2, 0);
    ctx.lineTo(size / 2, size);
  }
  ctx.stroke();
  if (p === "dots") {
    ctx.beginPath();
    const r = dotRadius(spec.gap, spec.width) * spec.scale;
    for (const [x, y] of [[0.25, 0.25], [0.75, 0.25], [0, 0.75], [0.5, 0.75], [1, 0.75]]) {
      ctx.moveTo(x * size + r, y * size);
      ctx.arc(x * size, y * size, r, 0, Math.PI * 2);
    }
    ctx.fill();
  }
  return tile;
}
