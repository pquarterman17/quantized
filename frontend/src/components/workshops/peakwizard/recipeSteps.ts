// Peak analyzer — the recipe's step ① baseline and step ② peak find as plain
// async functions (audit P2.4 slice 4). The wizard's hooks (usePeakBaseline,
// usePeakCandidates) and the batch runner (peakBatchPrep.ts) call exactly
// these, so a batch row is prepared by the same requests the wizard makes on
// that dataset — one definition of "what the recipe's baseline / find mean".

import {
  baselineALS,
  baselineAnchor,
  baselineEstimate,
  baselineModPoly,
  baselineRegion,
  baselineRollingBall,
  baselineShirley,
} from "../../../lib/api/baseline";
import { findPeaks, findXrdPeaks, type FindXrdBody } from "../../../lib/api/peaks";
import type { PeakRecipe } from "../../../lib/peakwizard";
import type { Peak } from "../../../lib/types";
import { directionField, resolvePeakDirection, splitPoint, type DirectionSource, type PeakDirection } from "../../../lib/peakDirection";
import { DEFAULT_PEAK_FIND, findOverrides, type PeakFindParams } from "../peaks/peakFindParams";
import { planFind, spectrumField, type XrdPrefs } from "../peaks/peakXrd";

/** Anchor points at the given X positions, each at the trace's y at the
 *  nearest point (finite points only), sorted by x and de-duplicated. */
export function anchorsAt(x: readonly number[], y: readonly number[], at: readonly number[]): [number, number][] {
  // levels-allowlist: baseline anchor points on a continuous x axis, sorted
  // for interpolation — never a column's category levels.
  const out = new Map<number, number>();
  for (const a of at) {
    let best = -1;
    for (let i = 0; i < x.length; i++) {
      if (!Number.isFinite(x[i]!) || !Number.isFinite(y[i]!)) continue;
      if (best < 0 || Math.abs(x[i]! - a) < Math.abs(x[best]! - a)) best = i;
    }
    if (best >= 0) out.set(x[best]!, y[best]!);
  }
  return [...out].sort((p, q) => p[0] - q[0]);
}

/** The recipe's auto-baseline over the working segment (x, y), or null when
 *  the recipe has none. The methods past the original three are the Baseline
 *  workshop's (useBaseline's callBaseline) on the same endpoints. */
export async function recipeBaseline(
  x: number[],
  y: number[],
  b: PeakRecipe["baseline"],
  direction: PeakDirection = "up",
): Promise<(number | null)[] | null> {
  if (direction === "up" || b.method === "none") return peakBaseline(x, y, b);
  // The baselines follow the LOW side of a trace, which is where peaks stand on it. Under dips the
  // trace is turned over its top, estimated, and turned back: the corrected trace y - baseline is then
  // the dips themselves (negative), with a baseline of zero, as the finder and the fits want them.
  let top = -Infinity;
  for (const v of y) if (Number.isFinite(v) && v > top) top = v;
  const turned = await peakBaseline(x, y.map((v) => top - v), b);
  return turned && turned.map((v) => (v === null ? null : top - v));
}

async function peakBaseline(
  x: number[],
  y: number[],
  b: PeakRecipe["baseline"],
): Promise<(number | null)[] | null> {
  switch (b.method) {
    case "none":
      return null;
    case "als":
      return (await baselineALS({ y, lam: b.lam, p: b.p })).baseline;
    case "rollingball":
      return (await baselineRollingBall({ y, radius: b.radius })).baseline;
    case "modpoly":
      return (await baselineModPoly({ x, y, order: b.order })).baseline;
    case "snip":
      return (await baselineEstimate({ x, y, method: "snip" })).baseline;
    case "shirley":
      return (await baselineShirley({ x, y, max_iter: b.maxIter ?? 50 })).baseline;
    case "anchor": {
      const anchors = anchorsAt(x, y, b.anchorX ?? []);
      if (anchors.length < 2) throw new Error("anchor-point baseline needs at least two anchor X positions in the range");
      return (await baselineAnchor({ x, y, anchors, method: b.anchorMethod ?? "pchip" })).baseline;
    }
    case "poly": {
      const fx = x.filter(Number.isFinite);
      if (fx.length === 0) return null;
      const lo = fx.reduce((m, v) => (v < m ? v : m), Infinity);
      const hi = fx.reduce((m, v) => (v > m ? v : m), -Infinity);
      return (await baselineRegion({ x, y, x_min: lo, x_max: hi, order: b.order })).background;
    }
  }
}

/** What decides which search a scan gets: its metadata and the user's XRD choices (./findSource). */
export interface FindSource {
  metadata: Record<string, unknown> | undefined;
  prefs: XrdPrefs;
  /** The dataset and the Y column searched: which way its peaks point is decided from them (lib/peakDirection). */
  data?: DirectionSource;
  yKey?: number | null;
}

/** The recipe's peak find over the (baseline-corrected) working trace. A powder XRD scan, as `planFind` rules it
 *  for the Peaks workshop's Find peaks, goes to the XRD search with the settings that differ from the route's
 *  defaults (the same `findOverrides` rule); anything else, and a call without a `source`, takes the plain find. The
 *  Advanced fields (lib/peakwizard's `PeakFindAdvanced`) go on the wire only
 *  when the recipe carries them — a recipe from before they existed sends
 *  exactly what it always did, and the route's defaults stay in charge. */
export async function recipeFind(x: number[], y: number[], find: PeakRecipe["find"], source?: FindSource): Promise<Peak[]> {
  return (await recipeFindAll(x, y, find, source)).peaks;
}

/** The peaks the model fit takes (at most `max_peaks`, the strongest) and, from the XRD search, the found peaks it
 *  leaves out (`rest`): their flanks stay in the data, so the fit must know where they are (./peakFitWindowRule).
 *  `setAside`: the XRD search refused features it saw (a hump, satellites), which are still in the data.
 *  The search is asked for every peak it can find and the cap is applied here, strongest first. */
export async function recipeFindAll(
  x: number[], y: number[], find: PeakRecipe["find"], source?: FindSource,
): Promise<{ peaks: Peak[]; rest: Peak[]; setAside: boolean; direction: PeakDirection }> {
  const direction = resolvePeakDirection(find.point, source?.data, source?.yKey ?? null).direction; // this dataset's own Y column
  if (source) {
    const plan = planFind(source.metadata ?? {}, splitPoint(findOverrides({ ...DEFAULT_PEAK_FIND, ...find } as PeakFindParams)).rest, source.prefs, direction);
    if (plan.path === "/api/peaks/find-xrd") {
      const extras = { ...plan.extras, max_peaks: Math.max(find.max_peaks, DEFAULT_PEAK_FIND.max_peaks) };
      const { peaks: all, rejected } = await findXrdPeaks({ x, y, ...extras } as FindXrdBody);
      const byStrength = [...all].sort((a, b) => b.prominence - a.prominence);
      const byCentre = (a: Peak, b: Peak) => a.center - b.center;
      return { peaks: byStrength.slice(0, find.max_peaks).sort(byCentre), rest: byStrength.slice(find.max_peaks).sort(byCentre), setAside: rejected.length > 0, direction };
    }
  }
  const { snr_threshold, min_prominence, max_peaks, point: _point, ...advanced } = find;
  const res = await findPeaks({
    x,
    y,
    snr_threshold,
    ...(min_prominence > 0 ? { min_prominence } : {}),
    max_peaks,
    ...advanced,
    ...directionField(direction),
    ...spectrumField(source?.metadata),
  });
  return { peaks: res.peaks, rest: [], setAside: false, direction };
}
