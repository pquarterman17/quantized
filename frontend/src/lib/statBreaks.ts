// Value-axis breaks of the half / split violin, paired and (vertical) lollipop plots.
//
// The Axis dialog's Y "Break" rows elide a stretch of the plot's Y axis (`lib/axisBreaks.ts`).
// The value axis of these three plots IS their Y axis, so it breaks the same way, as one broken
// linear axis. Mirror of `calc/statplots_breaks.py`: the same predicate (`breaksApply`), the same
// gap (a share of the kept span of the plot's own final domain) and the same positions, pinned
// by `tests/fixtures/wire/stat_value_breaks.json`. Pure and lazy (the Stat Stage only).

import { breakForward, breakGap, breakTicks, type AxisBreak } from "./axisBreaks";
import { normalizeBreaks } from "./axisFormat";
import { cutNote } from "./axisBreakCut";
import type { LollipopGeometry, PairedGeometry, SideViolinGeometry } from "./statDist3";

export interface BrokenValueAxis {
  breaks: AxisBreak[];
  gap: number;
  domain: [number, number];
  /** The forward positions of the domain's two ends. */
  lo: number;
  hi: number;
}

/** THE refusal, called by the stamp (screen) and mirrored by the export request validator:
 *  a numeric Y axis exists for the half / split violin, paired, a VERTICAL lollipop and a histogram
 *  of counts (`series` columns; `fit`: a distribution fit, which makes the Y axis a density and
 *  crosses the seam) only; a horizontal lollipop's Y axis holds category names. */
export function breaksApply(mode: string, horizontal?: boolean, series = 0, fit = false): boolean {
  if (mode === "histogram") return series > 1 || (series === 1 && !fit);
  if (mode === "sideviolin" || mode === "paired") return true;
  return mode === "lollipop" && !horizontal;
}

/** WHY a saved Y break is not drawn, or null when it is (or nothing is known yet): `breaksApply`'s reading in words,
 *  for the controls. The export gives the same reasons (`routes/export_statplots_dist3.check_hist_breaks`). `series`:
 *  the histogram's drawn series, or null while its draw is not there. */
export function yBreakRefusal(mode: string, facet: boolean, horizontal: boolean, series: number | null, fit = false): string | null {
  if (facet) return "The y-axis break stays saved but is not drawn on a facet grid.";
  if (mode === "histogram") {
    if (series === null || breaksApply(mode, false, series, fit)) return null;
    return "The y-axis break stays saved but is not drawn on a histogram with a distribution fit (its Y axis is a density): remove the fit, split it by a column or plot several columns.";
  }
  return breaksApply(mode, horizontal) ? null : "The y-axis break stays saved but is not drawn on a horizontal lollipop (its Y axis names the groups).";
}

const NUMERIC_X = ["histogram", "cdf", "qq", "probability", "marginal", "ridgeline"];

/** WHY a saved X-axis break is never drawn on a statistics plot (mirror of `calc/statplots_breaks.x_break_refusal`; the
 *  same words are the export's 422 detail, pinned by `tests/fixtures/wire/stat_x_breaks.json`). The Axis dialog's X rows
 *  break the line plot's X axis as separate frames; a statistics plot has one frame. */
export function xBreakRefusal(mode: string): string {
  return NUMERIC_X.includes(mode)
    ? "The x-axis break stays saved but is not drawn on this plot: its X axis is binned or smoothed across the whole range, so a cut would draw over the seam."
    : "The x-axis break stays saved but is not drawn on this plot: its X axis names groups, which have no numeric stretch to elide.";
}

/** The broken axis over `domain` (the plot's final Y domain), or null for no valid break or a
 *  degenerate domain. */
export function valueAxis(raw: unknown, domain: readonly [number, number]): BrokenValueAxis | null {
  const breaks = normalizeBreaks(raw);
  const [d0, d1] = domain;
  if (!breaks || !Number.isFinite(d0) || !Number.isFinite(d1) || !(d1 > d0)) return null;
  const gap = breakGap(breaks, d0, d1);
  const lo = breakForward(d0, breaks, gap);
  const hi = breakForward(d1, breaks, gap);
  return hi > lo ? { breaks, gap, domain: [d0, d1], lo, hi } : null;
}

/** `v`'s position along the broken axis as a fraction of it (0 at the domain's low end). */
export function valuePosition(a: BrokenValueAxis, v: number): number {
  return (breakForward(v, a.breaks, a.gap) - a.lo) / (a.hi - a.lo);
}

/** The major ticks: never inside a break nor on its edge. */
export function valueTicks(a: BrokenValueAxis): number[] {
  return breakTicks(a.domain[0], a.domain[1], a.breaks);
}

/** The Y coordinate of every drawn point of a violin / paired / lollipop geometry (mirror of
 *  `statplots_breaks.geometry_values`): marks, rain and mean marker; points, means and CI ends;
 *  dots and whisker ends. Outlines, stems and caps are shapes, not values. */
export function geometryValues(geo: SideViolinGeometry | PairedGeometry | LollipopGeometry): number[] {
  const out: number[] = [];
  if ("violins" in geo) {
    for (const v of geo.violins) {
      for (const m of v.marks ?? []) out.push(m.y);
      for (const p of v.rain ?? []) out.push(p[1]);
      if (v.mean) out.push(v.mean.y);
    }
  } else if ("means" in geo) {
    for (const p of [...geo.before, ...geo.after]) out.push(p[1]);
    for (const m of geo.means) out.push(m.mean, m.lo, m.hi);
  } else {
    for (const p of geo.dots) out.push(p[1]);
    for (const seg of geo.whiskers ?? []) for (const p of seg) out.push(p[1]);
  }
  return out;
}

/** The top of every bar of a histogram draw, series by series (mirror of
 *  `statplots_hist_breaks.hist_tops`): its count, or the stack's running total; a stack's bottoms
 *  are the series below's tops, already counted. */
export function histogramTops(sets: readonly { counts: readonly number[] }[], stackBars: readonly (readonly (readonly number[])[])[] | null): number[] {
  return stackBars ? stackBars.flatMap((row) => row.map((b) => b[3])) : sets.flatMap((s) => [...s.counts]);
}

/** The note for the geometry's values inside an elided stretch (null: none, or no breaks). */
export function geometryCutNote(geo: SideViolinGeometry | PairedGeometry | LollipopGeometry, raw: unknown): string | null {
  return raw ? cutNote(geometryValues(geo), raw) : null;
}
