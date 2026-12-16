// The small request fragments the Stat Stage's export requests share (colour
// levels, the palette, the error-bar footnote), split out of `statStageExport.ts`
// (its 500-line ceiling) with their behaviour unchanged.

import { resolvedPalette } from "../../lib/plotEncodingWire";
import type { ResolvedStatMarks } from "../../lib/statMarks";
import { barRuleWire } from "../../lib/barGeometry";
import { bracketPairs } from "../../lib/tierBrackets";
import { seriesLooksWire } from "../../lib/statSeriesLooks";

/** Wave 50: the look of each series of a bar chart (`series_looks`, aligned to the request's series), only when some series has one. */
export function looksWire(
  marks: ResolvedStatMarks | null | undefined, labels: readonly string[],
): { series_looks?: (Record<string, string | number | boolean | object> | null)[]; bar_width?: number; bar_gap?: number } {
  const series_looks = seriesLooksWire(marks?.seriesLooks, labels);
  return { ...(series_looks ? { series_looks } : {}), ...barRuleWire(marks) };
}

/** P1.4 Color-by on the wire: each group's colour LEVEL (`lib/statColor`,
 *  aligned with the request's groups) and the palette the canvas resolves, as
 *  hex. Without a colour factor only the palette rides, so the export colours
 *  by position / series as the canvas does. No title either: the canvas draws
 *  none (review finding: the export added "Value by Sample"). */
export function colorWire(levels: readonly (number | null)[] | null | undefined): {
  color_levels?: (number | null)[];
  palette?: string[];
} {
  return { ...(levels ? levelsWire(levels) : {}), ...paletteWire() };
}

/** A facet panel's half: its levels only (the palette rides the request). */
export function levelsWire(levels: readonly (number | null)[] | null | undefined): { color_levels?: (number | null)[] } {
  return levels ? { color_levels: [...levels] } : {};
}

/** The request's palette — ALWAYS, so a group or series without a colour
 *  level is drawn in the canvas' `seriesColor(i)`, not matplotlib's default
 *  (review finding: the bar export was blue under the screen's purple). */
export function paletteWire(): { palette?: string[] } {
  const palette = resolvedPalette();
  return palette ? { palette } : {};
}

/** `error_note` on the wire only when there is one, so a request without
 *  error bars stays the one it always was. */
export function noteWire(note: string | null | undefined): { error_note?: string } {
  return note ? { error_note: note } : {};
}

/** The export's `ci_level` for these marks: only a CI error bar at a level other than 95 carries one. */
export const ciWire = (m: Pick<ResolvedStatMarks, "errorBars" | "ciLevel">): { ci_level?: number } =>
  m.errorBars === "ci95" && m.ciLevel !== undefined ? { ci_level: m.ciLevel } : {};

/** An `axis_style` whose nested tiers, under group brackets, lose the repeated "column = " (`lib/tierBrackets.bracketPairs`; not an Origin page's merged cells). */
export function bracketTiers<T extends { tiers?: [string, string][] }>(style: T, m: Pick<ResolvedStatMarks, "tierBrackets">, cells: readonly string[] | null | undefined): T {
  return style.tiers && m.tierBrackets && !cells ? { ...style, tiers: bracketPairs(style.tiers) } : style;
}
