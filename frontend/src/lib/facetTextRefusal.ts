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

/** Does any of `channels`' styles ask for a text symbol (a literal string or a per-point source)? */
export function asksText(styles: Record<number, SeriesStyle>, channels: readonly number[]): boolean {
  return channels.some((ch) => styles[ch]?.markerText || styles[ch]?.markerTextFrom != null);
}

/** `styles` with the text fields removed (the same object when none has them). */
export function plainTextStyles(styles: Record<number, SeriesStyle>): Record<number, SeriesStyle> {
  if (!Object.values(styles).some((s) => s?.markerText || s?.markerTextFrom != null || s?.markerTextSize != null)) return styles;
  const out: Record<number, SeriesStyle> = {};
  for (const [k, s] of Object.entries(styles)) {
    const { markerText: _t, markerTextFrom: _f, markerTextSize: _s, ...rest } = s ?? {};
    void _t; void _f; void _s;
    out[Number(k)] = rest;
  }
  return out;
}

/** A wire series style without its text-symbol fields (the same object when it has none). */
export function plainWireStyle<T extends object>(style: T): T {
  const k = style as Record<string, unknown>;
  if (!("marker_text" in k || "marker_text_from" in k || "marker_text_size" in k || "marker_texts" in k)) return style;
  const { marker_text: _a, marker_text_from: _b, marker_text_size: _c, marker_texts: _d, ...rest } = k;
  void _a; void _b; void _c; void _d;
  return rest as T;
}
