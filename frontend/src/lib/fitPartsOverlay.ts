// The component curves under a joint peak fit (`FitOverlay.parts`): one curve per fitted peak and the
// fitted baseline, drawn with the composite and taken off with it. ONE rule for the canvas
// (lib/plotdata.ts -> uplotSeries.ts, the legend) and the vector export (lib/figureSpecOverlays.ts).
//
// Look: a peak is a thin SOLID line in its composite's colour (the composite itself is dashed); the
// baseline is a dotted mid-grey. The legend stays short: ONE row "peak components" (on the first peak, the rest
// carry "" = no row, as a fit band's upper edge does) and one "fit baseline" (not "peaks" / "baseline": the peak markers and a baseline preview own those names), however many peaks were fit.
//
// A peak curve is drawn ON the baseline (profile + baseline), so it sits on the data it describes
// instead of at the foot of the plot; peak profiles + baseline = the composite (lib/peakComponents.ts).

import type { PlotSeriesSpec } from "./plotdata";

/** One component curve; `y` aligns to the overlay's own `y`. `base`: the baseline, not a peak. */
export interface FitPart {
  label: string;
  y: (number | null)[];
  legend?: string;
  base?: true;
}

/** The baseline's colour (canvas, legend and export): a mid-grey legible on a light and a dark page. */
export const PART_GREY = "#7f7f7f";
/** A component line's width in px (thinner than a data line and the composite). */
export const PART_PX = 1;

/** True for a part's own series (a peak or the baseline). */
export const isPartSeries = (s: { part?: unknown }): boolean => !!s.part;

/** `parts` as extra columns + series after the fit curve and its `edges` band edges, or nothing: every part
 *  must align to the plotted rows (a longer one is a prefix, a shorter or a decimated payload drops them all). */
export function fitParts(
  parts: readonly FitPart[] | undefined,
  rows: number,
  edges: number,
  decimated?: boolean,
): { data: (number | null)[][]; series: PlotSeriesSpec[] } {
  const none = { data: [], series: [] };
  if (!parts?.length || decimated || parts.some((p) => p.y.length < rows)) return none;
  return {
    data: parts.map((p) => (p.y.length === rows ? p.y : p.y.slice(0, rows))),
    series: parts.map((p, k) => ({
      label: p.label, unit: "", overlay: true, part: { back: edges + 1 + k, ...(p.base ? { base: true as const } : {}) },
      ...(p.legend !== undefined ? { legend: p.legend } : {}),
    })),
  };
}
