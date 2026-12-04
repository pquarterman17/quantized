// Validation of the gap audit 4 G10 symbol values read from untrusted input
// (a `.dwk`, a graph template, a pinned publication style): review L5. The
// Inspector already validates what it writes; a file is not, and an invalid
// value made the canvas and the export disagree (`markerEvery: 2.5` drew every
// 5th point on screen and every point in the PDF, whose `calc.figure_symbols`
// rejects it). Both sides accept exactly what these accept.

import type { MarkerKind, SeriesStyle } from "./seriesStyleTypes";

/** "Symbol every N points": an integer 2..100000 (1 = every point = unset). */
export const validEvery = (v: unknown): v is number => Number.isInteger(v) && (v as number) > 1 && (v as number) <= 1e5;

/** A fill opacity: a number 0..1. */
export const validAlpha = (v: unknown): v is number => typeof v === "number" && v >= 0 && v <= 1;

/** One of Origin's other shapes (`lib/symbolGeometry.ts` holds their outlines); anything else reads as absent. */
export const validKind = (v: unknown): v is MarkerKind => typeof v === "string" && /^(hbar|vbar|(left|right)triangle|hexagon|pentagon|fivestar)$/.test(v);

/** A symbol edge width: a number 0..20 points (0 draws no edge); anything else reads as unset. */
export const validEdgeWidth = (v: unknown): v is number => typeof v === "number" && v >= 0 && v <= 20;

/** The look of a text symbol (item 55): a #rrggbb colour, bold, one of three generic font families. */
export const validTextColor = (v: unknown): v is string => typeof v === "string" && /^#[0-9a-fA-F]{6}$/.test(v);
export const validTextFont = (v: unknown): v is "serif" | "sans-serif" | "monospace" => v === "serif" || v === "sans-serif" || v === "monospace";

/** The symbol looks of item 55 as ONE table (style key, wire key, validator): the sanitizer, the export request, a
 *  saved figure and Copy format all read the same rule, so a value one of them drops none of them keeps. */
const LOOK: readonly (readonly [string, string, (v: unknown) => boolean])[] = [
  ["markerKind", "marker_kind", validKind], ["markerEdgeWidth", "marker_edge_width", validEdgeWidth],
  ["markerTextColor", "marker_text_color", validTextColor], ["markerTextBold", "marker_text_bold", (v) => v === true],
  ["markerTextFont", "marker_text_font", validTextFont],
];
type Bag = Record<string, unknown>;
/** The valid looks of `from` copied to `to`: `dir` "out" = style to wire, "in" = wire to style, "keep" = wire to wire. */
export function copyLook(from: object, to: object, dir: "out" | "in" | "keep"): void {
  for (const [k, w, ok] of LOOK) {
    const v = (from as Bag)[dir === "out" ? k : w];
    if (ok(v)) (to as Bag)[dir === "in" ? k : w] = v;
  }
}

/** A text symbol: 1-3 characters (plan item 24); anything else draws no text, as the export. */
export const validText = (v: unknown): v is string => typeof v === "string" && v.trim() !== "" && [...v].length <= 3;

/** A text symbol's font size, pt. */
export const validTextSize = (v: unknown): v is number => typeof v === "number" && v >= 4 && v <= 72;

/** `style` without an invalid `markerEvery` / `markerAlpha` / `markerText`. */
export function cleanSymbols<S extends SeriesStyle | null | undefined>(style: S): S {
  if (!style) return style;
  const out = { ...style };
  if (!validEvery(out.markerEvery)) delete out.markerEvery;
  if (!validAlpha(out.markerAlpha)) delete out.markerAlpha;
  if (!validText(out.markerText)) delete out.markerText;
  if (!validTextSize(out.markerTextSize)) delete out.markerTextSize;
  return out;
}

/** Every channel's style through `cleanSymbols`. */
export const cleanSymbolStyles = (styles: Record<number, SeriesStyle>): Record<number, SeriesStyle> =>
  Object.fromEntries(Object.entries(styles).map(([k, v]) => [k, cleanSymbols(v)]));
