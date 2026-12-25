// How a curve is drawn (line, scatter, line + symbol) as the quick controls
// show and set it: the Format panel, the curve's right-click menu and its
// mini-bar. Reads what the canvas draws, the Preferences default trace
// included, and writes an `explicit` style so that preference cannot add back
// what was just turned off.

import { markerDecision, seriesTrace } from "./markers";
import type { DefaultTrace, SeriesStyle } from "./types";

export type CurveMode = "line" | "scatter" | "both";

export function curveModeOf(style: SeriesStyle, trace: DefaultTrace): CurveMode {
  if (!markerDecision(style, trace).show) return "line";
  return (style.width ?? (seriesTrace(style, trace) === "Scatter" ? 0 : 1)) === 0 ? "scatter" : "both";
}

export function curveModePatch(style: SeriesStyle, mode: CurveMode): Partial<SeriesStyle> {
  // A line that was off comes back at the default width; a custom width is kept.
  return { marker: mode !== "line", explicit: true, width: mode === "scatter" ? 0 : style.width === 0 ? undefined : style.width };
}

/** A typed line width: blank is the default, null is not a width (the edit is refused). */
export function widthPatch(text: string): Partial<SeriesStyle> | null {
  if (text.trim() === "") return { width: undefined };
  const n = Number(text);
  return Number.isFinite(n) && n > 0 ? { width: n } : null;
}
