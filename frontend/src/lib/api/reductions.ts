// /api/reductions/* wrappers — split out of lib/api.ts (R8 bundle-diet
// pass, 2026-08-23; see api/reference.ts's header for why): every consumer
// is the lazy reductions workshop. NOT re-exported by lib/api.ts;
// useWilliamsonHall.ts / useFftThickness.ts / useReflectivityFft.ts import
// directly from this path.

import { getJSON, postJSON } from "./http";
import type { XrdIndexResult, XrdPhaseChoice } from "../xrdIndex";
import type { XrdMatchPattern, XrdMatchResult } from "../xrdMatch";
import type { FftThicknessResult, PawleyResult, ReflectivityFftResult, WilliamsonHallResult } from "../reductionTypes";

/** Crystallite size + microstrain from XRD peak positions and widths. */
export function williamsonHall(body: {
  two_theta_deg: number[];
  fwhm_deg: number[];
  wavelength_a?: number;
  k_factor?: number;
  instrumental_broadening_deg?: number;
}): Promise<WilliamsonHallResult> {
  return postJSON("/api/reductions/williamson-hall", body);
}

/** Film thickness from Laue-fringe periodicity via FFT (XRD). */
export function fftThickness(body: {
  /** The x values, in the unit `x_axis` names (the field name predates Q axes). */
  two_theta_deg: number[];
  x_axis?: "two_theta_deg" | "q_inv_angstrom" | "q_inv_nm";
  intensity: number[];
  wavelength_a?: number;
  two_theta_min?: number;
  two_theta_max?: number;
  window?: string;
  max_thickness_nm?: number;
}): Promise<FftThicknessResult> {
  return postJSON("/api/reductions/fft-thickness", body);
}

/** Kiessig-fringe FFT thickness(es) + superlattice analysis (XRR/NR). */
export function reflectivityFft(body: {
  x: number[];
  reflectivity: number[];
  is_neutron?: boolean;
  wavelength_a?: number | null;
  x_min?: number;
  x_max?: number;
  window?: string;
  preprocess?: string;
  max_thickness_nm?: number;
  peak_prominence_threshold?: number;
  x_axis?: "two_theta_deg" | "q_inv_angstrom" | "q_inv_nm";
  /** "auto" (default) estimates the critical edge, a number (Å⁻¹) gives it, "off" skips the refraction correction. */
  critical_q?: number | "auto" | "off";
}): Promise<ReflectivityFftResult> {
  return postJSON("/api/reductions/reflectivity-fft", body);
}


/** Whole-pattern Pawley unit-cell refinement for powder XRD. */
export function pawleyRefine(body: {
  two_theta: number[];
  intensity: number[];
  a: number;
  b: number;
  c: number;
  symmetry?: "P" | "F" | "I" | "A" | "B" | "C" | "R";
  alpha?: number;
  beta?: number;
  gamma?: number;
  tie?: "abc" | "ab" | "none";
  hkl_max?: number;
  wavelength?: number;
  min_two_theta?: number;
  max_two_theta?: number;
  profile_fwhm?: number;
  refine_cell?: boolean;
  max_iter?: number;
}): Promise<PawleyResult> {
  return postJSON("/api/reductions/pawley", body);
}

/** /api/reductions/spin-asymmetry's reply (NaN travels as null). */
export interface SpinAsymmetryResult {
  asymmetry: (number | null)[];
  d_asymmetry: (number | null)[];
  n_valid: number;
}

/** Neutron spin asymmetry (R++ - R--)/(R++ + R--) on one shared Q grid. */
export function spinAsymmetry(body: {
  r_pp: number[];
  r_mm: number[];
  dr_pp?: number[];
  dr_mm?: number[];
}): Promise<SpinAsymmetryResult> {
  return postJSON("/api/reductions/spin-asymmetry", body);
}

/** Phase-database phases the XRD indexer supports (cubic + hexagonal). */
export function xrdPhases(): Promise<{ phases: XrdPhaseChoice[]; default_wavelength: number }> {
  return getJSON("/api/reductions/xrd-phases");
}

/** A built-in phase's allowed reflections in a 2θ range + each peak's nearest (hkl). */
export function xrdIndex(body: {
  phase: string;
  peaks?: number[];
  wavelength?: number;
  tolerance?: number;
  two_theta_min?: number;
  two_theta_max?: number;
}, signal?: AbortSignal): Promise<XrdIndexResult> {
  return postJSON("/api/reductions/xrd-index", body, signal);
}

/** Peaks -> ranked phases (built-in + supplied patterns) with multi-phase residual
 *  matching. The wavelength is required for 2θ and d input alike (fail closed). */
export function xrdMatch(body: {
  peaks: number[];
  peak_unit?: "two_theta" | "d";
  intensities?: number[];
  wavelength: number;
  tolerance: number;
  two_theta_min: number;
  two_theta_max: number;
  patterns?: XrdMatchPattern[];
  include_builtin?: boolean;
  max_phases?: number;
  min_fom?: number;
  chance_guard?: boolean;
}, signal?: AbortSignal): Promise<XrdMatchResult> {
  return postJSON("/api/reductions/xrd-match", body, signal);
}
