// Origin's legend placement and the legend state an apply pins (decode #52, F-750): the nearest corner, the frame-anchored place, the title,
// and the separate legend boxes. Split out of `originFigureSelection.ts` (its module ceiling), which re-exports every name.
import type { LegendLook } from "./legendLookRead";
import type { MoreLegend } from "./moreLegends";
import { originLegendBoxes } from "./originLegendBoxes";
import { originLegendOrder } from "./originLegendOrder";
import type { OriginFigure } from "./originFigureTypes";
import { plotTitlePx } from "./originStatText";

/** Fraction of `v` along [lo, hi], in log10 space on a log axis (the same
 *  model the backend used to decode the position — see annotation_marks.py).
 *  NaN when the range is degenerate/invalid, so callers can bail. */
function axisFraction(v: number, lo: number, hi: number, log: boolean): number {
  if (log && lo > 0 && hi > 0 && v > 0) {
    const [a, b] = [Math.log10(lo), Math.log10(hi)];
    return b === a ? NaN : (Math.log10(v) - a) / (b - a);
  }
  return hi === lo ? NaN : (v - lo) / (hi - lo);
}

/** Map a figure's decoded Origin legend-box corner (data coords, box
 *  top-left) to the nearest legend corner preset, or null when no position
 *  decoded / the figure's range is degenerate. The store's `legendPos`
 *  presets are the four corners, so nearest-quadrant is the faithful apply. */
export function originLegendPos(
  fig: Pick<OriginFigure, "legend_pos" | "x_from" | "x_to" | "x_log" | "y_from" | "y_to" | "y_log">,
): "ne" | "nw" | "se" | "sw" | null {
  const p = fig.legend_pos;
  if (!p) return null;
  const fx = axisFraction(p.x, fig.x_from, fig.x_to, fig.x_log);
  const fy = axisFraction(p.y, fig.y_from, fig.y_to, fig.y_log); // 0 = bottom
  if (!Number.isFinite(fx) || !Number.isFinite(fy)) return null;
  return `${fy >= 0.5 ? "n" : "s"}${fx >= 0.5 ? "e" : "w"}` as "ne" | "nw" | "se" | "sw";
}

/** The decoder's own margin (`opju_text_marks._MARGIN`), as a fraction of the frame. */
const EDGE = 0.02;

/** Origin's decoded legend-box TOP-LEFT as a fraction of the plot FRAME
 *  (decode #52) — the faithful FRAME-anchored placement Origin actually draws,
 *  which corner-snap (`originLegendPos`) loses. Returns `[fx, fy]` with fx
 *  rightward from the left edge and fy DOWNWARD from the TOP edge (see
 *  `PlotView.legendFrameXY`). This is the exact inverse of the backend decode:
 *  `legend_pos` came from `frac_to_data(fracs, axes)` (annotation_marks.py), so
 *  `axisFraction` recovers the original stored frame fraction — `fx` directly,
 *  and `fy = 1 - axisFraction_y` because `axisFraction` measures UP from the
 *  bottom while the stored fraction (and our convention) measures DOWN from the
 *  top. Returns null when no position decoded, the range is degenerate, OR the
 *  box top-left lands OUTSIDE the frame ([0, 1]²): an out-of-frame decode is
 *  left to the corner-snap `legendPos` fallback rather than clamp-guessed. A
 *  corner within `EDGE` of the frame's left or top edge stands on that edge
 *  (F-1615: 42PO's legend, stored a rounding outside the corner). */
export function originLegendFrameXY(
  fig: Parameters<typeof originLegendPos>[0],
): [number, number] | null {
  const p = fig.legend_pos;
  if (!p) return null;
  const fx = axisFraction(p.x, fig.x_from, fig.x_to, fig.x_log);
  const fyUp = axisFraction(p.y, fig.y_from, fig.y_to, fig.y_log); // 0 = bottom
  if (!Number.isFinite(fx) || !Number.isFinite(fyUp)) return null;
  const fy = 1 - fyUp; // 0 = top (box top-left, matches the stored fraction)
  if (fx < -EDGE || fx > 1 || fy < -EDGE || fy > 1) return null; // out of frame → corner-snap
  return [Math.max(0, fx), Math.max(0, fy)];
}

/** The legend state `applyOriginFigure` pins for a figure (decode #52): the
 *  decoded legend-box corner preset (only when the position decoded — never
 *  guessed), the decoded legend title header, AND the faithful FRAME-anchored
 *  box position. `legendTitle` and `legendFrameXY` are ALWAYS present (null
 *  when absent/untrustworthy) so re-applying / switching figures clears a
 *  previous figure's stale title and stale anchor. Spread into the apply
 *  `set({...})` in place of the bare `legendPos` conditional — one call site
 *  per apply branch, so the coupled legend fields never drift apart. */
export function originLegendState(
  fig: Parameters<typeof originLegendPos>[0] & Pick<OriginFigure, "legend_title" | "plot_title" | "text_pt" | "show_legend" | "legend_boxes" | "legend_order" | "legend_above" | "legend_columns">,
  curveChannels?: Record<number, number>,
): {
  /** The decoded plot title (F-141), "" when the file proves none: always present, like the fields below. */
  plotTitle: string;
  /** The title's size, only where the file states one (the apply starts from the default view: `originApplyReset`). */
  titleFont?: { size: number };
  showLegend: boolean;
  legendPos?: "ne" | "nw" | "se" | "sw";
  legendTitle: string | null;
  legendFrameXY: [number, number] | null;
  legendSize: null;
  /** Separate legend boxes (`originLegendBoxes`); always present, so a re-apply clears a previous figure's. */
  legendLook: LegendLook | undefined;
  moreLegends: MoreLegend[] | undefined;
} {
  const size = plotTitlePx(fig);
  const pos = originLegendPos(fig);
  const boxes = originLegendBoxes(fig, curveChannels, originLegendFrameXY);
  const rows = originLegendOrder(fig, curveChannels); // the text's own row order (F-872)
  const columns = fig.legend_columns && Math.min(fig.legend_columns, 6); // entries of one line of Origin's text
  return {
    plotTitle: fig.plot_title ?? "",
    ...(size ? { titleFont: { size } } : {}),
    showLegend: fig.show_legend !== false, // a page Origin draws no legend on (F-149) hides it; else shown, clearing a stale hide
    ...(pos ? { legendPos: pos } : {}),
    legendTitle: fig.legend_title ? fig.legend_title : null,
    // above the frame: only the place, how it aligns (left, centre, right); -1 says above (`frameAnchorStyle`)
    legendFrameXY: fig.legend_above === undefined ? originLegendFrameXY(fig) : [Math.round(fig.legend_above * 2) / 2, -1],
    legendSize: null,
    ...boxes,
    // entries Origin's text puts on one line are columns, read row by row: in the look, so a drag or resize keeps them
    legendLook: rows || columns ? { ...boxes.legendLook, ...(rows && { order: rows }), ...(columns && { columns, byRow: true }) } : boxes.legendLook,
  };
}
