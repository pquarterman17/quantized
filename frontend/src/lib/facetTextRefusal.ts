// The ONE refusal of per-point text symbols on a FACET GRID (plan item 24), small and store-free so the screen
// (`Stage/MultiPanelStage`) and the export request builder (`markerTextSpec.withSpecTexts`) call the same
// predicate with the same two inputs:
//
//   split  the grid is split by a group or an encoding (its panels' series are not one per channel);
//   grey   the "Excluded rows" mode is on "greyed" (the panels are rebuilt from their full level plus companions;
//          the screen reads `excludedDisplay === "grey"`, the export reads that it was handed a ghoster).
//
// A refused grid draws the series' PLAIN marker on both sides: the text fields are stripped from the style
// (`plainTextStyles` for the canvas' `SeriesStyle`, `plainWireStyle` for the export's wire style), never left to
// draw one literal string (the "A" of `markerText`) on every point or letters the canvas would not draw.

import type { SeriesStyle } from "./seriesStyleTypes";

/** Why a facet grid draws no per-point text, or null when it can. */
export function facetTextRefusal(o: { split: boolean; grey: boolean }): string | null {
  if (o.split) return "Text symbols are not drawn on a facet grid split by a group or an encoding.";
  return o.grey ? "Text symbols are not drawn on a facet grid that greys excluded rows." : null;
}

/** Does `style` ask for PER-POINT text (a source), as `markerTextRows.textSourceOf` reads it? A literal-only symbol
 *  (`markerText` alone) is one string on every point, needs no row alignment, and is never refused. */
function hasSource(style: SeriesStyle | undefined): boolean {
  const from = style?.markerTextFrom;
  if (from === "letters" || from === "rows") return true;
  if (typeof from === "object" && from !== null) return typeof from.name === "string" && from.name !== "";
  return Number.isInteger(from) && (from as number) >= 0;
}

/** Does any of `channels`' styles ask for per-point text? */
export function asksText(styles: Record<number, SeriesStyle>, channels: readonly number[]): boolean {
  return channels.some((ch) => hasSource(styles[ch]));
}

/** `styles` with the text fields removed from the series that ask for per-point text; literal-only symbols stay
 *  (the same object when no series asks). */
export function plainTextStyles(styles: Record<number, SeriesStyle>): Record<number, SeriesStyle> {
  if (!Object.values(styles).some(hasSource)) return styles;
  const out: Record<number, SeriesStyle> = {};
  for (const [k, s] of Object.entries(styles)) {
    if (!hasSource(s)) { out[Number(k)] = s; continue; }
    const { markerText: _t, markerTextFrom: _f, markerTextSize: _s, ...rest } = s ?? {};
    void _t; void _f; void _s;
    out[Number(k)] = rest;
  }
  return out;
}

/** A wire series style without its text-symbol fields when it carries a per-point source (`marker_text_from` or
 *  `marker_texts`); a literal-only style, and one with neither, is returned as it is. */
export function plainWireStyle<T extends object>(style: T): T {
  const k = style as Record<string, unknown>;
  if (k.marker_text_from == null && k.marker_texts == null) return style;
  const { marker_text: _a, marker_text_from: _b, marker_text_size: _c, marker_texts: _d, ...rest } = k;
  void _a; void _b; void _c; void _d;
  return rest as T;
}
