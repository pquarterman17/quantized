// What a series' symbol look may hold beyond the first eight shapes (plan item 55), and the ONE table that copies it
// between a style and the export wire: a shape kind, an edge width, a text symbol's colour, bold and font family. LAZY
// (the marks chunk and the export builders): the canvas reads a look through `marks()`, which validates here; the request
// builders (`exportStyles`, `graphFormat`) are lazy chunks themselves and import this directly. Nothing in the eager
// bundle reads these keys: a saved publication style passes them through as stored (`publicationStyles`), and the
// backend (`calc/figure_symbol_kinds.py`, `figure_symbols.py`, `figure_text_symbols.py`) and every reader here validate.

import type { MarkerInterior, MarkerKind, SeriesStyle } from "./seriesStyleTypes";

/** One of Origin's other shapes (`lib/symbolGeometry.ts` holds their outlines); anything else reads as absent. */
export const validKind = (v: unknown): v is MarkerKind => typeof v === "string" && /^(hbar|vbar|(left|right)triangle|hexagon|pentagon|fivestar)$/.test(v);

/** What a closed symbol shows inside (`MarkerInterior`). */
export const validInterior = (v: unknown): v is MarkerInterior =>
  typeof v === "string" && /^(dot|smalldot|plus|cross|hline|vline|half(left|right|top|bottom))$/.test(v);

/** A jitter: a fraction 0..0.25 of the plot's width or height (0 = none). */
export const validJitter = (v: unknown): v is number => typeof v === "number" && v >= 0 && v <= 0.25;

/** A symbol edge width: a number 0..20 points (0 draws no edge); anything else reads as unset. */
export const validEdgeWidth = (v: unknown): v is number => typeof v === "number" && v >= 0 && v <= 20;

/** The edge thickness is still Origin's own (an imported curve whose size and edge are the imported ones, on a page whose size is
 *  decoded): Origin draws the edge INSIDE the symbol's size (F-1539, F-1800), so the symbol is as wide as its size says, on screen as in
 *  the export. Without the page the export has no page scale and draws the edge outside (`calc.figure_symbols`): the screen does the same. */
export const originEdged = (s: SeriesStyle | undefined): boolean =>
  !!s?.originPt?.page && validEdgeWidth(s.markerEdgeWidth) && s.markerEdgeWidth === s.originPt.markerEdgeWidth && s.markerSize === s.originPt.markerSize;

/** Whether a symbol body is stored in the colour of its edge: one solid symbol, which follows the edge through the theme's contrast
 *  rule (black on a dark canvas turns into the ink, both of it). A body that DIFFERS from the edge is drawn as stored (F-1800). */
export const bodyIsEdge = (edge: string | undefined, body: string): boolean => edge?.toLowerCase() === body.toLowerCase();

/** The look of a text symbol (item 55): a #rrggbb colour, bold, one of three generic font families. */
export const validTextColor = (v: unknown): v is string => typeof v === "string" && /^#[0-9a-fA-F]{6}$/.test(v);
export const validTextFont = (v: unknown): v is "serif" | "sans-serif" | "monospace" => v === "serif" || v === "sans-serif" || v === "monospace";

/** The symbol looks of item 55 as ONE table (style key, wire key, validator): the sanitizer, the export request, a
 *  saved figure and Copy format all read the same rule, so a value one of them drops none of them keeps. */
const LOOK: readonly (readonly [string, string, (v: unknown) => boolean])[] = [
  ["markerKind", "marker_kind", validKind], ["markerEdgeWidth", "marker_edge_width", validEdgeWidth],
  ["markerTextColor", "marker_text_color", validTextColor], ["markerTextBold", "marker_text_bold", (v) => v === true],
  ["markerTextFont", "marker_text_font", validTextFont],
  ["markerInterior", "marker_interior", validInterior], ["jitterX", "jitter_x", validJitter], ["jitterY", "jitter_y", validJitter],
];
type Bag = Record<string, unknown>;
/** The valid looks of `from` copied to `to`: `dir` "out" = style to wire, "in" = wire to style, "keep" = wire to wire. */
export function copyLook(from: object, to: object, dir: "out" | "in" | "keep"): void {
  for (const [k, w, ok] of LOOK) {
    const v = (from as Bag)[dir === "out" ? k : w];
    if (ok(v)) (to as Bag)[dir === "in" ? k : w] = v;
  }
}
