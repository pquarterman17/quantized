// /api/magnetometry/* wrappers — split out of lib/api.ts (R8 bundle-diet
// pass, 2026-08-23; see api/reference.ts's header for why): every consumer
// is the lazy magtools/hysteresis workshops. NOT re-exported by lib/api.ts;
// they import directly from this path.

import { postJSON } from "./http";
import type { CalcResult } from "../types";

/** Analyze an M-H loop -> Hc / Mr / Ms / squareness / loop area / SFD. */
export function hysteresisAnalysis(body: {
  h: number[];
  m: number[];
  saturation_fraction?: number;
  pre_smooth?: number;
  virgin_detect?: boolean;
  /** Names the field unit in the notes ("100 Oe apart"). */
  field_unit?: string;
}): Promise<CalcResult> {
  return postJSON("/api/magnetometry/hysteresis", body);
}

/** One held column (temperature, ...): one value per row of `h`. */
export interface HeldColumnBody { name: string; values: number[] }

export interface HysteresisLoopSummary {
  /** Hc: half the distance between the two M = 0 crossings. */
  HcMean: number | null;
  /** Loop shift (exchange bias): the midpoint of the two crossings. */
  HShift?: number | null;
  /** Hc known to about this much, from the field spacing at the crossings. */
  HcUncertainty?: number | null;
  /** Vertical shift: the midpoint of the two remanences. */
  MShift?: number | null;
  MrMean: number | null;
  MsMean: number | null;
  squareness: number | null;
  loopArea: number | null;
  SFD: { peakH: number | null; fwhm: number | null };
  tailsOpen: boolean;
  /** The high-field slope of a closed loop (a linear background), null when there is none. */
  backgroundSlope: number | null;
  /** Present when each loop's own background was removed first. */
  chi?: number | null;
  warnings: string[];
}

export interface HysteresisLoopEntry {
  index: number;
  /** Rows `[start, stop)` of the request's finite (h, m) pairs. */
  start: number;
  stop: number;
  n: number;
  /** "single" (the whole input), "held" (a held column steps) or "sweeps" (repeated full sweeps). */
  how: string;
  held: Record<string, number>;
  cycle: number;
  summary: HysteresisLoopSummary | null;
  error: string | null;
}

export interface HysteresisLoopsResponse { loops: HysteresisLoopEntry[]; notes: string[] }

/** Find the loops of one worksheet (a held column that steps, repeated field sweeps) and,
 *  with `analyse`, analyse each on its own rows: Hc / Mr / Ms per loop. */
export function hysteresisLoops(body: {
  h: number[];
  m: number[];
  held?: HeldColumnBody[];
  analyse?: boolean;
  subtract_background?: boolean;
  saturation_fraction?: number;
  field_unit?: string;
}): Promise<HysteresisLoopsResponse> {
  return postJSON("/api/magnetometry/hysteresis-loops", body);
}

/** Subtract a linear high-T background from M(T) -> corrected moment + fit.
 *  M-vs-T ONLY: the window is one-sided, so on a hysteresis loop the intercept
 *  it removes carries +Ms and the loop is sheared down by that much. Use
 *  {@link subtractHysteresisBackground} for M(H) (BUG-021). Both routes take
 *  pydantic `list[float]`, which rejects the `null` a NaN stringifies to —
 *  drop gaps with `lib/api/finitePairs.ts` before calling. */
export function subtractMagBackground(body: {
  temperature: number[];
  moment: number[];
  fit_range?: [number, number] | null;
  auto_fraction?: number;
  /** One flag per row: the rows the fit reads (omitted = every row). The subtraction is applied to every row. */
  fit_rows?: boolean[] | null;
}): Promise<{ corrected: (number | null)[]; slope: number; intercept: number; warning?: string }> {
  return postJSON("/api/magnetometry/subtract-background", body);
}

/** Remove a linear dia/paramagnetic background from an M(H) loop: both
 *  saturated tails are fit separately, the average slope (susceptibility χ) is
 *  removed, and the loop is re-centred on its saturation midpoint. The third
 *  returned quantity is an `offset` — the vertical shift removed — NOT the
 *  intercept `subtractMagBackground` reports. */
export function subtractHysteresisBackground(body: {
  h: number[];
  m: number[];
  hi_fraction?: number;
  min_points?: number;
  /** One flag per row: the rows the tails are found and fitted on (omitted = every row). */
  fit_rows?: boolean[] | null;
}): Promise<{
  corrected: (number | null)[]; slope: number; offset: number; warning?: string;
  /** The tails the background was read from are still open (branches not merged): it is not reliable. */
  tails_open?: boolean; tail_opening?: number | null; tail_message?: string;
}> {
  return postJSON("/api/magnetometry/subtract-hysteresis-background", body);
}

/** Explicit-basis sample normalization (MAIN_PLAN #42): converts the field
 *  axis and divides the raw moment by the chosen basis's divisor, which the
 *  backend computes itself from the entered profile values + units. Returns
 *  the full calculation record for provenance. A missing/invalid profile
 *  field is a 422 naming that field. */
export function normalizeMagMoment(body: {
  x: number[];
  y: number[];
  from_field: string;
  to_field: string;
  from_moment: string;
  basis: string;
  to_moment: string;
  geometry: string;
  profile: Record<string, { value: number | null; unit: string }>;
}): Promise<{
  x: (number | null)[];
  y: (number | null)[];
  x_unit: string;
  y_unit: string;
  warning: string;
  basis: string;
  geometry: string;
  factor: number;
  divisor: number;
  divisor_unit: string;
  mass_g: number | null;
  area_cm2: number | null;
  volume_cm3: number | null;
  canonical: Record<string, number>;
  equation: string;
  geometry_equation: string;
}> {
  return postJSON("/api/magnetometry/normalize", body);
}

/** Convert applied field to internal field for a named sample geometry.
 * Magnetization must already be volume-normalized.  Returned error arrays
 * are the internal-field uncertainty: sqrt(sigma_H^2 + (N sigma_M)^2) per M
 * column, or sigma_H alone when only applied-field uncertainty was sent. */
export function demagCorrectField(body: {
  field: number[];
  magnetization: number[];
  shape: string;
  field_unit: string;
  magnetization_unit: string;
  magnetization_errors?: number[][];
  /** Applied-field 1-sigma columns (in `field_unit`), combined in quadrature. */
  field_errors?: number[][];
}): Promise<{
  field: (number | null)[];
  field_errors: (number | null)[][];
  field_unit: string;
  magnetization_unit: string;
  shape: string;
  n_factor: number;
  n_cgs: number;
}> {
  return postJSON("/api/magnetometry/demag-correct", body);
}
