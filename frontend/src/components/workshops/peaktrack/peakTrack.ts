// Peak tracking, the pure half: the scans in tracking order, the default seed,
// and the result as a Library dataset. No React, no store, no fetch.

import type { TrackPeakResponse } from "../../../lib/api/seriesAnalysis";
import { parseQuantity } from "../../../lib/metadataCleanup";
import { metaValue, pathLabel, type MetaPath } from "../../../lib/metadataKeys";
import type { DataStruct } from "../../../lib/types";

export interface Scan {
  id: string;
  name: string;
  x: number[];
  y: number[];
  meta: Record<string, unknown>;
}

export interface OrderedScan extends Scan {
  /** The series coordinate: the metadata value, or the 1-based position. */
  at: number;
}

/** Scans in tracking order. With a metadata `field` they are sorted by it (a
 *  scan without a number there is left out and named); else kept as picked. */
export function orderScans(scans: readonly Scan[], field: MetaPath | null): { ordered: OrderedScan[]; unit: string; left: string[] } {
  if (!field) return { ordered: scans.map((s, i) => ({ ...s, at: i + 1 })), unit: "", left: [] };
  const units = new Set<string>();
  const left: string[] = [];
  const ordered: OrderedScan[] = [];
  for (const s of scans) {
    const raw = metaValue(s.meta, field);
    const q = raw === undefined ? null : parseQuantity(raw);
    if (!q || "error" in q) {
      left.push(`${s.name}: no numeric ${pathLabel(field)}`);
      continue;
    }
    if (q.unit) units.add(q.unit);
    ordered.push({ ...s, at: q.n });
  }
  ordered.sort((a, b) => a.at - b.at);
  return { ordered, unit: units.size === 1 ? [...units][0]! : "", left };
}

/** The X of the point standing highest above the line through the scan's two ends. */
export function defaultSeed(x: readonly number[], y: readonly number[]): number | null {
  const n = x.length;
  if (n === 0) return null;
  const slope = x[n - 1] !== x[0] ? (y[n - 1]! - y[0]!) / (x[n - 1]! - x[0]!) : 0;
  let best = 0;
  let bestAbove = -Infinity;
  for (let i = 0; i < n; i++) {
    const above = y[i]! - (y[0]! + slope * (x[i]! - x[0]!));
    if (above > bestAbove) {
      bestAbove = above;
      best = i;
    }
  }
  return Number(x[best]!.toPrecision(6));
}

/** 5 % of the x range (the backend's own automatic half-width). */
export function autoWindow(x: readonly number[]): number {
  let lo = Infinity;
  let hi = -Infinity;
  for (const v of x) {
    if (v < lo) lo = v;
    if (v > hi) hi = v;
  }
  return Number.isFinite(hi - lo) ? Number((0.05 * (hi - lo)).toPrecision(3)) : 0;
}

/** What the heights, widths and areas of a run are measured from. A linear
 *  baseline is drawn through the window's ends, so a peak nearly as wide as the
 *  window has its own tails subtracted: said when that happened. */
export function baselineNote(scans: readonly Scan[], res: TrackPeakResponse, settings: Record<string, unknown>): string {
  if (settings["baseline"] !== "linear") return "No baseline subtracted: heights, widths and areas are measured from zero.";
  const half = Number(settings["window"]);
  const narrow = scans.some((s, i) => (res.fwhm[i] ?? 0) > 0.8 * (half > 0 ? half : autoWindow(s.x)));
  return narrow
    ? "Linear baseline: the window is narrow for this peak, so height, width and area read low; widen it."
    : "Linear baseline through each window's ends subtracted before fitting.";
}

/** Scans whose fitted width stopped at the fit's upper limit (the Gaussian σ or
 *  Lorentzian γ equal to the window half-width): the width, height and area
 *  there are the window's, not the peak's. */
export function widthAtLimit(scans: readonly Scan[], res: TrackPeakResponse, settings: Record<string, unknown>): string[] {
  const perHalf = settings["shape"] === "lorentzian" ? 2 : 2.355;
  const half = Number(settings["window"]);
  return scans.flatMap((s, i) => {
    const limit = perHalf * (half > 0 ? half : autoWindow(s.x));
    return limit > 0 && (res.fwhm[i] ?? 0) >= 0.99 * limit
      ? [`${s.name}: width at the window limit, so height, FWHM and area are not reliable`]
      : [];
  });
}

export interface TrackContext {
  xLabel: string;
  xUnit: string;
  yUnit: string;
  seriesLabel: string;
  seriesUnit: string;
  settings: Record<string, unknown>;
}

export const TRACK_COLUMNS = ["Position", "Position ± SE", "Height", "FWHM", "Area", "R²"] as const;

/** One row per scan in tracking order (NaN where no peak was found). */
export function trackStruct(scans: readonly OrderedScan[], res: TrackPeakResponse, ctx: TrackContext): DataStruct {
  const nan = (v: number | null | undefined): number => (v == null ? Number.NaN : v);
  return {
    time: scans.map((s) => s.at),
    values: scans.map((_, i) => [res.center[i], res.centerErr[i], res.height[i], res.fwhm[i], res.area[i], res.R2[i]].map(nan)),
    labels: [...TRACK_COLUMNS],
    units: [ctx.xUnit, ctx.xUnit, ctx.yUnit, ctx.xUnit, "", ""],
    metadata: {
      source: "peak-track",
      x_column_name: ctx.seriesLabel,
      x_column_unit: ctx.seriesUnit,
      text_columns: { Dataset: scans.map((s) => s.name) },
      peakTrack: {
        ...ctx.settings,
        tracked: ctx.xLabel,
        sources: scans.map((s) => ({ id: s.id, name: s.name })),
        notFound: scans.flatMap((s, i) => (res.found[i] ? [] : [`${s.name}: ${res.reason[i]}`])),
        widthAtLimit: widthAtLimit(scans, res, ctx.settings),
      },
    },
  };
}
