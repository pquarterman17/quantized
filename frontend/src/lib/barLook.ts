// The look of a bar or an area on the canvas (wave 50, `bar-looks`): fill colour, opacity, pattern, border and bar width, read from the
// style keys `SeriesStyle.fillColor` ... `barWidth`. Lazy (the marks chunk, `marksImpl`; `marksLoader.usesMarks` asks for it).
// The export is `calc/figure_bar_look.py`; the two read the same values (`tests/fixtures/wire/bar_look.json`) and a bad one is read as
// absent on both sides. A figure that sets none of the keys is drawn exactly as before.

import type uPlot from "uplot";

import { resolveDrawColor } from "./contrastColor";
import { cleanGradient, type BarGradient } from "./barGradient";
import { DEFAULT_PATTERN_GAP, DEFAULT_PATTERN_WIDTH, MAX_PATTERN_GAP, MAX_PATTERN_WIDTH, MIN_PATTERN_GAP, patternTile } from "./fillPattern";
import type { FillPattern, SeriesStyle } from "./seriesStyleTypes";
import { translucent } from "./uplotFill";
import { plotRatio } from "./plotRatio";

export const MIN_BAR_WIDTH = 0.05;
export const MAX_BAR_WIDTH = 1;
export const MAX_EDGE_WIDTH = 20;
const HEX = /^#[0-9a-fA-F]{6}$/;
const TOKEN = /^--[a-z0-9-]+$/;

/** The validated look of one series: every field absent unless the style set it validly. */
export interface BarLook {
  /** Fill colour (token or hex), or "none". */
  fill?: string;
  /** Fill opacity 0..1. */
  alpha?: number;
  pattern?: Exclude<FillPattern, "none">;
  patternColor?: string;
  /** Points; the default when unset. */
  patternWidth: number;
  patternGap: number;
  /** Border colour (token or hex), or "none". */
  edge?: string;
  /** Border width, points. */
  edgeWidth?: number;
  /** Share of the slot a bar fills. */
  barWidth?: number;
  /** A colour-map fill (F-1360): painted per bar by the canvas that has the bars' boxes, not by `barPaint`. */
  gradient?: BarGradient;
}

const colour = (v: unknown, none: boolean): string | undefined =>
  typeof v === "string" && ((none && v === "none") || HEX.test(v) || TOKEN.test(v)) ? v : undefined;
const num = (v: unknown, lo: number, hi: number): number | undefined => (typeof v === "number" && Number.isFinite(v) && v >= lo && v <= hi ? v : undefined);

const PATTERN_NAMES = ["forward", "backward", "cross", "horizontal", "vertical", "grid", "dots"];

/** The look keys of `style` that validate, each on its own (an invalid one is dropped, as on the export): what a saved style may carry. */
export function cleanLookKeys(style: SeriesStyle | undefined): Partial<SeriesStyle> {
  const out: Partial<SeriesStyle> = {};
  if (!style) return out;
  const put = <K extends keyof SeriesStyle>(k: K, v: SeriesStyle[K] | undefined): void => {
    if (v !== undefined) out[k] = v;
  };
  put("fillColor", colour(style.fillColor, true));
  put("fillGradient", cleanGradient(style.fillGradient));
  put("fillAlpha", num(style.fillAlpha, 0, 1));
  put("fillPattern", style.fillPattern && PATTERN_NAMES.includes(style.fillPattern) ? style.fillPattern : undefined);
  put("patternColor", colour(style.patternColor, false));
  put("patternWidth", num(style.patternWidth, 0.01, MAX_PATTERN_WIDTH));
  put("patternGap", num(style.patternGap, MIN_PATTERN_GAP, MAX_PATTERN_GAP));
  put("edgeColor", colour(style.edgeColor, true));
  put("edgeWidth", num(style.edgeWidth, 0, MAX_EDGE_WIDTH));
  put("barWidth", num(style.barWidth, MIN_BAR_WIDTH, MAX_BAR_WIDTH));
  return out;
}

/** The validated look of `style`, or null when it sets none (the series is drawn as before). */
export function barLookSpec(style: SeriesStyle | undefined): BarLook | null {
  const k = cleanLookKeys(style);
  const look: BarLook = {
    fill: k.fillColor,
    alpha: k.fillAlpha,
    pattern: k.fillPattern as BarLook["pattern"],
    patternColor: k.patternColor,
    patternWidth: k.patternWidth ?? DEFAULT_PATTERN_WIDTH,
    patternGap: k.patternGap ?? DEFAULT_PATTERN_GAP,
    edge: k.edgeColor,
    edgeWidth: k.edgeWidth,
    barWidth: k.barWidth,
    gradient: k.fillGradient,
  };
  return look.fill || look.alpha != null || look.pattern || look.edge || look.edgeWidth != null || look.barWidth != null || look.gradient ? look : null;
}

/** What the canvas paints: the fill (a colour or a repeating pattern), and the border. `stroke` is the series' resolved colour. */
export interface BarPaint {
  fill: uPlot.Series.Fill;
  stroke: string;
  width: number;
  /** The pattern's tile at `scale` device pixels per point (with the plain fill under it), for a Canvas2D painter that has no uPlot. */
  tile?: (scale: number) => HTMLCanvasElement;
}

/** The paint of `look` over a series drawn in `stroke` at line `width`. `resolve` maps a token or hex to a canvas colour; `guard` is the
 *  contrast guard of the border (a border invisible on the canvas is swapped for ink); a FILL is never guarded: the author's white
 *  bar with a black border stays white. `alpha` is the opacity a plain fill has (a bar 0.7, an area 0.25), `area` that there is no
 *  border (an area's line is the series' stroke, and the canvas cannot outline a fill). */
export function barPaint(
  look: BarLook,
  stroke: string,
  width: number,
  opts: { resolve: (c: string) => string; guard: (c: string) => string; alpha: number; area?: boolean },
): BarPaint {
  const base = look.fill === "none" ? null : opts.resolve(look.fill ?? stroke);
  const pct = Math.round((look.alpha ?? opts.alpha) * 100);
  const face = base ? translucent(base, pct) : null;
  const w = opts.area ? 0 : (look.edgeWidth ?? width);
  const edge = look.edge === "none" || w <= 0 ? null : opts.guard(opts.resolve(look.edge ?? stroke));
  const pattern = look.pattern;
  const lines = look.patternColor ? opts.resolve(look.patternColor) : (edge ?? base ?? stroke);
  // With no fill under it a pattern is drawn on the canvas itself: guard its colour like the border's.
  const ink = base ? lines : opts.guard(lines);
  let fill: uPlot.Series.Fill = face ?? "transparent";
  const line = edge ?? "transparent";
  if (!pattern) return { fill, stroke: line, width: edge ? w : 0 };
  const tile = (scale: number): HTMLCanvasElement => patternTile({ pattern, gap: look.patternGap, width: look.patternWidth, color: ink, background: face, scale });
  const cache = new Map<number, CanvasPattern | null>();
  fill = (u: uPlot) => {
    const k = plotRatio(u);
    if (!cache.has(k)) cache.set(k, u.ctx.createPattern(tile(k), "repeat"));
    return cache.get(k) ?? face ?? "transparent";
  };
  return { fill, stroke: line, width: edge ? w : 0, tile };
}

/** The contrast guard of a border colour on this canvas (`resolveDrawColor`). */
export const edgeGuard = (isDarkBg: boolean, ink: string): ((c: string) => string) => (c) => resolveDrawColor(c, isDarkBg, ink);
