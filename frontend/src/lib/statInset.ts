// The magnifier inset on a Stat plot: which plots take one, the window it magnifies and its
// export wire. Pure, and imported only by lazy code (the Stat Stage chunk).
//
// The flat plot's inset (`lib/inset.ts`, `PlotView.inset`) is a uPlot re-plot of series. A Stat plot
// reuses its MODEL (`InsetView`: `x`, `y`, `at`, `lines`, so it saves and moves like the flat
// one) but magnifies by drawing the plot's own painter again over a sub-domain
// (`StatDrawData.view`, `Stage/StatInsetBox.tsx`). The export twin is `calc/figure_stat_inset.py`;
// `calc/statplots_inset.py` is the Python half of this file and `tests/fixtures/wire/stat_inset.json`
// pins what they share: the refusal words and the window <-> axes-fraction mapping.
//
// Coordinates are the export axes' own, so a number means the same on both sides: category `k`
// (0-based) of a box or violin plot sits at x = k + 1 (domain [0.5, n + 0.5]), of a bar plot at
// x = k ([-0.5, n - 0.5]); a histogram's X is the data's. A histogram magnifies any window; a category
// plot magnifies values and a contiguous run of WHOLE categories (`lib/statInsetCategories`).

import type { InsetView } from "./plotview";
import { clampAt, DEFAULT_INSET_AT, insetOwner, type UpRect } from "./inset";
import { categoryRun, categoryWindowRefusal, isCategoryMode, snapToCategories } from "./statInsetCategories";

export const STAT_INSET_MODES = ["box", "violin", "histogram", "bar"] as const;
export type StatInsetMode = (typeof STAT_INSET_MODES)[number];

/** A painter's view window over its own axes (absent part = the whole axis). */
export interface StatView {
  x?: [number, number];
  y?: [number, number];
}

/** A plot's full ranges, in the export axes' coordinates. */
export interface StatInsetDomain {
  x: [number, number];
  y: [number, number];
}

/** What the plot's state says about whether an inset can be drawn. */
export interface StatInsetFacts {
  faceted?: boolean;
  nested?: boolean;
  broken?: boolean;
  /** The window's x and the plot's x range: a category plot's window must be a run of whole categories. */
  window?: { x: readonly number[]; domainX: readonly number[] };
}

/** WHY a Stat plot draws no inset (null: it does). Called by the controls' note, the canvas and the
 *  export request; the export route says the same words (`calc.statplots_inset.inset_refusal`). */
export function statInsetRefusal(mode: string, f: StatInsetFacts = {}): string | null {
  if (!(STAT_INSET_MODES as readonly string[]).includes(mode)) {
    return "An inset is available on box, violin, histogram and bar plots; this plot type draws none.";
  }
  if (f.faceted) return "An inset is not drawn on a facet grid: each panel draws alone, with no shared frame to magnify.";
  if (f.nested) return "An inset is not drawn on a nested (two-factor) category axis: its two-tier labels do not fit a magnifier.";
  if (f.broken) return "An inset is not drawn on a broken value axis: a cut axis has no single linear window to magnify.";
  return f.window ? categoryWindowRefusal(mode, f.window.x, f.window.domainX) : null;
}

/** A histogram's seed windows its X axis; a category plot's seed is the whole X axis (the whole run of categories). */
export const windowsX = (mode: StatInsetMode): boolean => mode === "histogram";

const ascending = (r: readonly number[] | null | undefined): r is [number, number] =>
  !!r && Number.isFinite(r[0]) && Number.isFinite(r[1]) && r[0] < r[1];

/** The centred `fraction` of [lo, hi]. */
function central(lo: number, hi: number, fraction: number): [number, number] {
  const mid = (lo + hi) / 2;
  const half = ((hi - lo) * fraction) / 2;
  return [mid - half, mid + half];
}

/** The window a new inset opens on: the central 30 % of the magnified axis (the flat inset's seed,
 *  `lib/inset.centralRange`). A category plot seeds its value axis; a histogram seeds its X and keeps
 *  the whole count axis (its tallest bar is in view whatever the window). */
export function seedWindow(mode: StatInsetMode, d: StatInsetDomain): { x: [number, number]; y: [number, number] } {
  return windowsX(mode)
    ? { x: central(d.x[0], d.x[1], 0.3), y: [...d.y] }
    : { x: [...d.x], y: central(d.y[0], d.y[1], 0.3) };
}

/** The saved inset when it is this kind's own window, else null. */
export const ownWindow = (saved: InsetView | null | undefined, mode: StatInsetMode): InsetView | null => (saved && insetOwner(saved) === mode ? saved : null);

/** The window the inset shows: the saved one while it was zoomed on THIS kind (`InsetView.stat`) and still lands on
 *  this plot (an overlapping, ordered range), else the seed. A window from another kind, from the flat plot or from a
 *  save that never said (untagged) is not inherited: a Histogram's count window on a Bar read counts against means. A category plot's x is snapped outward to whole categories. */
export function resolveWindow(
  carried: InsetView | null | undefined, mode: StatInsetMode, d: StatInsetDomain,
): { x: [number, number]; y: [number, number] } {
  const saved = ownWindow(carried, mode);
  const seed = seedWindow(mode, d);
  const lands = (r: readonly number[] | null | undefined, dom: readonly number[]) =>
    ascending(r) && r[1] > dom[0] && r[0] < dom[1];
  const y = saved && lands(saved.y, d.y) ? (saved.y as [number, number]) : seed.y;
  // A category plot honours a saved x only when it already is a run of whole categories: the x another plot type left
  // behind (a histogram's data range) never narrows it.
  const keep = isCategoryMode(mode) ? !!saved && categoryRun(saved.x, d.x) !== null : !!saved && lands(saved.x, d.x);
  return { x: [...(keep ? saved!.x : seed.x)], y: [...y] };
}

/** The source region as y-UP fractions of the plot frame ([x0, y0, x1, y1], the connector rule's
 *  input, `lib/inset.insetConnectors`): where the window sits inside the plot's own domain. */
export function sourceFractions(d: StatInsetDomain, win: { x: [number, number]; y: [number, number] }): UpRect {
  const fx = (v: number) => (v - d.x[0]) / (d.x[1] - d.x[0]);
  const fy = (v: number) => (v - d.y[0]) / (d.y[1] - d.y[0]);
  return [fx(win.x[0]), fy(win.y[0]), fx(win.x[1]), fy(win.y[1])];
}

/** `win` re-ranged to the part of it the user dragged: `px` are fractions [x0, y0, x1, y1] of the
 *  inset's plot area (y-UP, any order). A category plot widens the dragged x to whole categories
 *  (given the plot's `domainX`; a drag that is mostly vertical keeps the whole window's x, a values-only zoom).
 *  Null for a sliver. */
export function zoomedWindow(
  mode: StatInsetMode, win: { x: [number, number]; y: [number, number] }, px: readonly [number, number, number, number],
  domainX?: readonly number[],
): { x: [number, number]; y: [number, number] } | null {
  const [a, b] = [Math.min(px[0], px[2]), Math.max(px[0], px[2])];
  const [c, e] = [Math.min(px[1], px[3]), Math.max(px[1], px[3])];
  const pick = (lo: number, hi: number, f0: number, f1: number): [number, number] => [lo + f0 * (hi - lo), lo + f1 * (hi - lo)];
  const y = pick(win.y[0], win.y[1], c, e);
  const across = (b - a) >= 0.02;
  const raw = pick(win.x[0], win.x[1], a, b);
  const x: [number, number] = windowsX(mode) ? raw : isCategoryMode(mode) && domainX && across ? snapToCategories(raw, domainX) : win.x;
  if (!(y[1] > y[0]) || !(x[1] > x[0])) return null;
  if ((e - c) < 0.02 || (windowsX(mode) && !across)) return null; // a click, not a zoom
  return { x: [...x], y: [...y] };
}

/** The `inset` of a statistics export request (`calc/statplots_inset.py`). */
export interface StatInsetWire {
  x: [number, number];
  y: [number, number];
  domain: StatInsetDomain;
  at: InsetView["at"];
  lines: boolean;
}

/** The `inset` of an export request, or null: the window, the plot's domain and the flat inset's
 *  placement. Always names the window; the export never seeds one of its own. */
export function statInsetWire(
  mode: string, f: StatInsetFacts, saved: InsetView | null | undefined, d: StatInsetDomain | null,
): StatInsetWire | null {
  if (!d || statInsetRefusal(mode, f)) return null;
  const win = resolveWindow(saved, mode as StatInsetMode, d);
  if (statInsetRefusal(mode, { ...f, window: { x: win.x, domainX: d.x } })) return null; // fail closed: never export a window the route refuses
  return { ...win, domain: { x: [...d.x], y: [...d.y] }, at: clampAt(saved?.at ?? DEFAULT_INSET_AT), lines: saved?.lines ?? true };
}
