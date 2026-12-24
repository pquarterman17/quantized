// /api/peaks/* wrappers beyond `peaksIntegrate` (which stays in lib/api.ts —
// used eagerly). Split out here (R8 bundle-diet pass, 2026-08-23; see
// api/reference.ts's header for why): every one of these is the lazy peaks
// workshop only. NOT re-exported by lib/api.ts; the peaks workshop imports
// directly from this path.

import { getJSON, postJSON } from "./http";
import type { MultiFitResult, Peak, SinglePeakFit } from "../types";
import type { components } from "./schema";
import type { KaLines } from "../xrdWavelength";

/** A candidate the XRD search removed, and why (nothing leaves the list silently). */
export interface RejectedPeak {
  center: number;
  fwhm: number;
  height: number;
  kind: "broad" | "pedestal" | "ka2" | "satellite" | "narrow" | "dropped";
  reason: string;
  parentCenter?: number;
}

/** What /find-xrd says about the source lines it used and whether the data carry a Kα2 at all. */
export interface XrdSourceInfo {
  source: {
    origin: "file" | "anode" | "none"; anode: string | null; wavelength_a: number | null;
    ka1_a: number | null; ka2_a: number | null; ka2_ratio: number | null; doublet: boolean;
  };
  ka2: { present: boolean | null; ratio: number | null; n: number } | null;
}

/** One anode of the calc source table (`GET /api/peaks/xray-sources`). */
export interface XraySource { name: string; ka1_a: number; ka2_a: number; kb_a: number; ka2_ratio: number }

/** The one X-ray source table (the frontend keeps no copy) and the anode assumed by default. */
export function getXraySources(): Promise<{ assumed: string; anodes: XraySource[] }> {
  return getJSON("/api/peaks/xray-sources");
}

/** The /find settings the XRD search takes (no derivative finders) + the source lines. */
export type FindXrdBody = Omit<Parameters<typeof findPeaks>[0], "finder" | "smooth_window" | "strict_prominence"> & Partial<KaLines> & {
  /** One declared wavelength (a monochromated beam: no doublet). */
  wavelength_a?: number;
  /** The anode to assume when the data declare no lines (an entry of `getXraySources`). */
  anode?: string;
  /** false: the Kα doublet option is off (satellites are still screened). */
  doublet?: boolean;
};

/** Powder-XRD peak search: count-noise thresholds, hump, Kα2 and satellite screens, weak
 *  neighbours (/api/peaks/find-xrd). `rejected` lists what was removed. */
export function findXrdPeaks(
  body: FindXrdBody,
): Promise<{ peaks: Peak[]; background: (number | null)[]; rejected: RejectedPeak[] } & Partial<XrdSourceInfo>> {
  return postJSON("/api/peaks/find-xrd", body);
}

/** Robust peak detection -> peak list + estimated background. Omitted
 *  settings take the route defaults; the `_deg` fields are in x units, and
 *  `bg_*` picks the detector's own background (SNIP default). Powder-XRD
 *  callers opt into `strict_prominence` to suppress background ripples. */
export function findPeaks(body: {
  x: number[];
  y: number[];
  snr_threshold?: number;
  min_prominence?: number;
  max_peaks?: number;
  sensitivity?: string;
  min_separation?: number;
  max_window_deg?: number;
  min_width_deg?: number;
  max_width_deg?: number;
  bg_method?: "snip" | "polynomial";
  bg_poly_degree?: number;
  bg_iterative?: boolean;
  strict_prominence?: boolean;
  /** Finder mode: residual (default), first-derivative zero crossings or second-derivative minima. */
  finder?: "residual" | "derivative1" | "derivative2";
  /** Savitzky-Golay window for the derivative finders (odd >= 5; 0 = automatic). */
  smooth_window?: number;
  /** A spectrum: keep bands as close as its own resolution allows (calc/peak_neighbours.py). */
  close_neighbours?: boolean;
  /** "down": dips (absorption bands of a transmittance): heights and areas are negative. */
  direction?: "up" | "down";
}): Promise<{ peaks: Peak[]; background: (number | null)[]; widenedWidth?: { from: number; to: number } }> {
  return postJSON("/api/peaks/find", body);
}

/** Seed for a peak fit — center/FWHM/height (+ optional eta for pseudo-Voigt). */
export interface PeakSeed {
  center: number;
  fwhm: number;
  height: number;
  eta?: number;
}

/** Fit one peak in a window to a named shape (/api/peaks/fit). */
export function fitPeak(body: {
  x: number[];
  y: number[];
  x_lo: number;
  x_hi: number;
  seed_center: number;
  seed_fwhm?: number;
  model?: string;
  /** Keep the centre inside [x_lo, x_hi] and the width inside the window. */
  bounded?: boolean;
  /** A linear background term (a window holding a neighbour's tail is not flat). */
  sloped?: boolean;
  /** "down": dips (absorption bands of a transmittance): heights and areas are negative. */
  direction?: "up" | "down";
} & Partial<KaLines>): Promise<SinglePeakFit> {
  return postJSON("/api/peaks/fit", body);
}

/** Fit all peaks + a polynomial background simultaneously (/api/peaks/fit-multi). */
export function fitMultiPeak(body: {
  x: number[];
  y: number[];
  peaks: PeakSeed[];
  model?: string;
  bg_degree?: number;
  constrain?: boolean;
  link_mode?: string;
  /** "counts": weight by 1/sqrt(counts); `count_scale` = counts per unit of y (omitted: unknown, relative weights). */
  /** true: the background degree is chosen from the data (`bg_degree` is then ignored). */
  bg_auto?: boolean;
  weighting?: "none" | "counts";
  count_scale?: number;
  /** "down": dips (absorption bands of a transmittance): heights and areas are negative. */
  direction?: "up" | "down";
} & Partial<KaLines>): Promise<MultiFitResult> {
  return postJSON("/api/peaks/fit-multi", body);
}

// ── mixed-shape peak model fit (audit P2.4) ──────────────────────────────────
export type PeakModelFitRequest = components["schemas"]["PeakModelFitRequest"];
export type PeakModelFitResponse = components["schemas"]["PeakModelFitResponse"];

/** Per-peak shapes + polynomial background with per-parameter start/vary/
 *  bounds/ties (/api/peaks/model-fit). Synchronous on the server (30 s cap):
 *  `signal` only stops the CLIENT waiting — a cancelled fit still finishes
 *  server-side and its response is dropped. */
export function fitPeakModel(
  body: PeakModelFitRequest,
  signal?: AbortSignal,
): Promise<PeakModelFitResponse> {
  return postJSON("/api/peaks/model-fit", body, signal);
}

// ── batch integration (ORIGIN_GAP_PLAN #35) ──────────────────────────────────

/** One integrated window of one spectrum (NaN travels as null). */
export interface IntegrateBatchPeak {
  region: [number, number];
  area: number | null;
  area_pct: number | null;
  centroid: number | null;
  height: number | null;
  position: number | null;
  fwhm: number | null;
  /** False = this window alone could not be integrated (`error` says why); the others still were. */
  ok?: boolean;
  error?: string;
  /** Kept points inside the window. */
  n_points?: number;
}

/** One spectrum's row from /api/peaks/integrate-batch: `peaks` has an entry per window, each
 *  with its own `ok` / `error`; the row is `ok` only when every window integrated, and its
 *  `error` then lists the ones that did not (or says why the whole spectrum failed, with no `peaks`). */
export interface IntegrateBatchRow {
  index: number;
  label: string;
  ok: boolean;
  error?: string;
  shift_samples: number;
  shift_x: number;
  /** Present when alignment was asked for; false = no trustworthy shift, integrated unshifted. */
  aligned?: boolean;
  align_note?: string;
  total_area: number | null;
  peaks?: IntegrateBatchPeak[];
}

export interface IntegrateBatchResponse {
  regions: [number, number][];
  n_spectra: number;
  n_regions: number;
  aligned: boolean;
  reference: number;
  baseline: string;
  results: IntegrateBatchRow[];
  n_failed: number;
}

export interface IntegrateBatchRequest {
  /** One grid shared by every spectrum — the only form alignment accepts. */
  x?: number[];
  /** Each spectrum's own x (datasets measured on different grids). */
  xs?: number[][];
  spectra: number[][];
  regions: [number, number][];
  baseline?: "linear" | "none" | "tangent";
  align?: boolean;
  reference?: number;
  labels?: string[];
  /** "down": dips (absorption bands of a transmittance): heights and areas are negative. */
  direction?: "up" | "down";
}

/** Integrate fixed windows across many spectra (/api/peaks/integrate-batch). */
export function integratePeaksBatch(body: IntegrateBatchRequest, signal?: AbortSignal): Promise<IntegrateBatchResponse> {
  return postJSON("/api/peaks/integrate-batch", body, signal);
}

export interface AlignPeaksResponse {
  /** Reference-peak position per spectrum (null = could not be measured). */
  positions: (number | null)[];
  /** X shift per spectrum: add to X to put the peak on `target`. */
  shifts: (number | null)[];
  target: number;
  ok: boolean[];
  errors: (string | null)[];
  method: string;
  /** The window each spectrum was measured in (null = not measured); differs per spectrum when `follow`. */
  windows?: ([number, number] | null)[];
}

/** Peak positions in [lo, hi] (parabola through the top three points) and the
 *  X shifts that align every spectrum to `target` (default: the first's). */
export function alignPeaks(
  body: { xs: number[][]; ys: number[][]; lo: number; hi: number; target?: number; min_snr?: number; follow?: boolean; direction?: "up" | "down" },
  signal?: AbortSignal,
): Promise<AlignPeaksResponse> {
  return postJSON("/api/peaks/align", body, signal);
}
