// Fit recipe types: how a fit was weighted and the reproducible recipe +
// result snapshot saved on a dataset. Extracted whole from lib/types.ts
// (which re-exports them) when the statistics-version and direct-weighting
// fields took it past its module-size pin. Types only: no runtime code.
// FitOverlay (the fit curve on the plot) moved here too when the Curve Fit
// band field took lib/types.ts past its pin again.

import type { FitBandEdges } from "./fitBandOverlay";

/** Fit weighting mode (Sol GUI audit — weighting connected to error columns):
 *  - `none`    — unweighted least squares (default)
 *  - `yerr`    — 1-sigma errors from the plotted Y's designated error column
 *  - `poisson` — counting statistics, dy = sqrt(max(|y|, 1))
 *  - `manual`  — a user-picked channel holding per-point sigma
 *  - `direct`  — a user-picked channel holding the WEIGHTS themselves
 *                (Origin's "Direct weighting": w is used as given)
 *  yerr/poisson/manual resolve to a `dy` vector (backend applies 1/dy^2);
 *  `direct` resolves to the request's `weights` vector. */
export type WeightMode = "none" | "yerr" | "poisson" | "manual" | "direct";

/** Reproducible weighting choice, stored in FitSpec provenance so recompute +
 *  pipeline reproduce it. `errKey` is the sigma-column channel index for `yerr`
 *  (resolved from `errKeys` at fit time) and `manual`, and the weight-column
 *  index for `direct`; absent for none/poisson. */
export interface FitWeighting {
  mode: WeightMode;
  errKey?: number;
  /** Origin's "Scale Error with sqrt(Reduced Chi-Sqr)" turned OFF: the error
   *  column is taken as absolute sigmas. Stored only when false (on is the
   *  default, and an unweighted fit always scales). */
  scaleErrors?: false;
}

/** A reproducible fit recipe + result snapshot saved on a dataset (audit P1 #3).
 *  `xKey`/`yKey` capture the channels fit at record time so a recompute
 *  reproduces the original analysis; they're absent on legacy `{model}` specs
 *  (recompute then falls back to the live plotted selection). */
export interface FitSpec {
  model: string;
  /** A small-angle fit that was smeared: by which column, and how (lib/fitResolution). A replay smears the same way or refuses. */
  smearing?: { kind: "pinhole" | "slit"; column: string };
  /** Plotted X channel at fit time (`null` = the dataset's `time` axis). */
  xKey?: number | null;
  /** Primary plotted Y channel that was fit. */
  yKey?: number;
  /** Weighting used at fit time; absent = unweighted (legacy + `none`). */
  weight?: FitWeighting;
  /** Fitted parameters from the last fit/recompute (result snapshot). */
  params?: number[];
  /** Compact result summary kept beside the authoritative recipe. Full
   *  fitted curves/residual arrays stay transient and are regenerated from
   *  `model` + `params` when a result is opened. Null errors represent held
   *  parameters whose uncertainty was not estimated. */
  errors?: (number | null)[];
  R2?: number;
  RMSE?: number;
  AIC?: number;
  chiSqRed?: number;
  nFree?: number;
  /** Optimizer exit flag (1 = success, 0 = did not converge). */
  exitFlag?: number;
  /** MAIN_PLAN #30 — the rest of the reproducible recipe.
   *
   *  The x-window the fit actually consumed, AFTER row exclusions and filters
   *  pruned it. Without this a recipe says which channels were fit but not
   *  which part of them, so "fit the peak" and "fit the whole scan" are
   *  indistinguishable on reopening. */
  range?: [number, number];
  /** Original worksheet row ids used by an explicit AnalysisSelection.
   * Absent means the whole current analysis view (legacy behavior). */
  rowIds?: number[];
  /** The range the user CHOSE for the fit (the Fit range section): X values and/or worksheet rows
   *  (0-based, ends included). `rowIds` stays what replays; this lets a re-run reopen on the same
   *  range. Absent = the whole data. A release before it drops it on open + save and still replays
   *  by `rowIds` (safe-drop: the range display is lost, never the subset). */
  fitRange?: { x?: [number, number]; rows?: [number, number]; rowIds?: number[] };
  /** Raw row count; structural insert/delete invalidates positional `rowIds`. */
  sourceRowCount?: number;
  /** Ordered X digest; detects reorder/replace edits preserving row count. */
  rowXFingerprint?: string;
  /** Ordered digest of persistent worksheet-row identities (duplicate-X safe). */
  rowIdentityFingerprint?: string;
  /** Points the fit consumed — the cheap corroborator for `range`: same window,
   *  different count means the underlying rows changed. */
  nPoints?: number;
  /** ISO time the fit was first produced. */
  fittedAt?: string;
  /** ISO time the recalc graph last RE-ran it. Present = the numbers on screen
   *  came from a recompute over changed data, not from the original fit — the
   *  historical-vs-recomputed distinction the audit asked for. */
  recomputedAt?: string;
  /** Which corrections were active on the source when the fit ran (names only,
   *  e.g. ["smooth", "bgPoly"]). Preprocessing changes what was fit, so a
   *  recipe that omits it can look reproducible while silently not being. */
  preprocessing?: string[];
  /** Starting values actually used. Absent = the model's registry defaults, so
   *  an untouched fit records nothing and stays lean. */
  p0?: number[];
  /** Indices of `p0` entries the user never typed: the automatic guess made on
   *  the data that was fitted. A replay on other data guesses again (lib/fitAutoStart.ts)
   *  instead of reusing that first dataset's guess. Recorded in a fit STEP and in the saved fit (a Recalculate guesses again).
   *  A release before it drops it on open + save and recalculates from the recorded `p0`, as before (safe-drop). */
  autoStart?: number[];
  /** This fit's own recalculation mode (plan item 61, W56): "auto" refits when its data change, "manual" only marks it out of date,
   *  "off" (Never) freezes it. Absent: it follows the project's mode (`recalcMode`), which is what every older file did.
   *  A release before it drops the key on open + save and follows its project mode (safe-drop; lib/workspaceRungSets.ts). */
  recalc?: "auto" | "manual" | "off";
  /** Parameter bounds, `null` where unbounded — JSON has no Infinity literal,
   *  and leaning on `JSON.stringify`'s silent Infinity→null is how a bound
   *  turns into garbage on the round trip. */
  lower?: (number | null)[];
  upper?: (number | null)[];
  /** Parameters held at their start value instead of being fitted. */
  fixed?: boolean[];
  /** Ties, one per parameter ("" = free): replayed with the fit. A release before it drops it, and refits untied. */
  constraints?: string[];
  /** How the reported parameter errors were derived. `covariance` = from the
   *  fitter's covariance matrix (`calc_errors`); `none` = not computed. The
   *  audit asked for the uncertainty METHOD because "±0.02" means different
   *  things depending on where it came from. */
  uncertainty?: "covariance" | "none";
  /** Which definitions the result snapshot's statistics follow
   *  (lib/fitStatsVersion.ts). 2 = current: (JᵀWJ)⁻¹ errors, RMSE in y
   *  units, AIC with the weight term. ABSENT = a result saved before
   *  2026-11 (Hessian errors, weighted RMSE): a recompute keeps those
   *  definitions until the user runs "Update statistics". */
  statsVersion?: 2;
}

/** The curve an analysis overlay (fit / baseline / peaks / dy/dx) was
 *  computed FOR, recorded by its producer when the overlay is made -- the Y
 *  it read and the X it read that Y against (`xKey` null = the time column;
 *  on a T1,R1,T2,R2 sheet R2's binding is `{ yKey: R2, xKey: T2 }`, #666's
 *  own-X rule). A per-series-X view places the overlay in THAT X's block
 *  (lib/overlayPlacement.ts) and never guesses the owner from the live plot.
 *  Required, so the compiler finds every producer. */
export interface OverlayBinding {
  yKey: number;
  xKey: number | null;
}

/** A fit curve to overlay on the plot, tagged with the dataset it was fit to
 *  (so it only renders while that dataset is active). `y` aligns to the
 *  dataset's rows (null = gap). */
export interface FitOverlay {
  datasetId: string;
  binding: OverlayBinding;
  y: (number | null)[];
  /** Curve Fit's shaded band around this curve (./fitBandOverlay.ts). */
  band?: FitBandEdges;
  /** Drawn by the Curve Fit panel: only then is the curve a thinner dashed line
   *  and unstyled Line data gains markers (lib/fitOverlayStyle.ts). Quick Fit,
   *  the peak envelope, reflectivity, ... leave it unset and keep the plain look. */
  curveFit?: true;
  /** The legend entry ("fit: ExpDec1"); absent = "fit". Not saved: a reopened curve is named from its dataset's fit (`fitOverlayName`). */
  name?: string;
  /** A DISPLAY curve (P4 phase 2, lib/fitCurve.ts): `y` holds the fit only
   *  at its display rows (undefined = drawn across, null = a gap) and the
   *  full-resolution curve is fetched from here (`fullFitOverlay`). */
  full?: FitCurveSource;
  /** The same curve (and its band / component curves) evaluated on a dense grid, drawn in place of the polyline through the data rows
   *  (lib/fitDense.ts). In memory only: never saved, re-derived from the model on reopen. */
  dense?: DenseFit;
}

/** A fit curve on its own dense X grid (lib/fitDense.ts). `rowX` / `rowY` are the row-aligned X and curve the grid was derived
 *  FOR: whatever scaling or offset the plot applied to its copy of the columns is found by comparing them (lib/fitDense.denseAffine),
 *  and a curve the plot changed in any other way is drawn through its rows as before. */
export interface DenseFit {
  /** Ascending grid, within the fitted span. */
  x: number[];
  /** The model on `x` (null where it has no value). */
  y: (number | null)[];
  rowX: readonly (number | null)[];
  rowY: readonly (number | null)[];
  /** One per `FitOverlay.band` entry (confidence / prediction edges, peak components, baseline), in order. */
  edges?: { y: (number | null)[]; rowY: readonly (number | null)[] }[];
}

/** Where a display curve's full resolution comes from (lib/fitCurve.ts):
 *  the server's stored fit by `resultId`, else `model` evaluated at
 *  `params` on the fit's own x -- bit-identical to the fit's `yFit`. */
export interface FitCurveSource {
  resultId: string | null;
  model: string;
  params: number[];
  /** The dataset row of each fitted point, in fit order. */
  rows: number[];
  /** Each fitted point's x, as posted to the fit. */
  x: number[];
}

/** Peak markers to overlay (points only). `y` is sparse — null except at the
 *  data points nearest each peak center. Tagged with the source dataset. */
export interface PeakOverlay {
  datasetId: string;
  /** The curve the peaks were found on (OverlayBinding). */
  binding: OverlayBinding;
  y: (number | null)[];
}

/** An estimated baseline to overlay as a line, aligned 1:1 with the dataset's
 *  plotted x. Tagged with the source dataset (drops out when stale/mismatched). */
export interface BaselineOverlay {
  datasetId: string;
  /** The curve the baseline was estimated for (OverlayBinding). */
  binding: OverlayBinding;
  y: (number | null)[];
  /** `y` is a lean preview's DISPLAY column (a large SNIP / ModPoly estimate,
   *  lib/api/resultArrays): real values at ~8k rows, `undefined` between, which
   *  the canvas draws across. Never export it as is: `upgradeBaselineOverlay`
   *  (store/fitOverlayUpgrade) swaps in the full baseline, and a figure that
   *  still meets this flag drops the overlay and says so (figureSpecOverlays). */
  lean?: true;
  /** A Peak Analyzer model fit's FITTED background (not an estimate): the fit
   *  it belongs to. In memory only -- it makes the background figure content
   *  saved with that fit (lib/figureOverlays), unlike a baseline preview. */
  fitOf?: FitOverlay;
}
