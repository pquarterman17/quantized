// Wire shapes of POST /api/reductions/{williamson-hall,fft-thickness,
// reflectivity-fft} (routes/reductions.py -> calc.reductions*) PLUS
// POST /api/rsm/{analyze,strain} (routes/rsm.py -> calc.rsm) — the RSM trio
// (RsmPeak/RsmAnalysisResponse/RsmStrainResponse) joined this file 2026-08-19
// (J2/P1.6b), moved verbatim from lib/types.ts for the same reason the
// original reductions block moved: funding a new field under that file's
// pinned ceiling (architecture.test.ts's TS_MODULE_PINS) without raising it.
// Split out of lib/types.ts (LIBRARY_WORKBOOK_UX_PLAN PR A1, 2026-08-14) so a
// first-class `WorkbookNode`/`Dataset.workbookId` addition could land there
// without raising its pinned ceiling — this block was a self-contained,
// single-domain leaf (nothing else in types.ts references these
// interfaces), so it moved verbatim with no behavior change.
// NaN-typed fields (undefined grain size, no superlattice detected) serialize
// as null — the routes return `dict[str, Any]`, which FastAPI runs through
// pydantic's JSON-mode encoder, converting NaN to null (verified empirically;
// same convention as `RsmStrainResponse` below).

/** Response of POST /api/reductions/williamson-hall. */
export interface WilliamsonHallResult {
  grain_size_nm: number | null; // null when the fit intercept <= 0 (undefined)
  microstrain: number;
  r2: number;
  plot_x: number[];
  plot_y: number[];
  fit_line: [number, number];
  /** Peaks no wider than the instrument, whose width was clamped to ~0 (absent from older results). */
  clamped_peaks?: number;
  /** Sentences the backend says a reader must know (the clamped-peak count). */
  warnings?: string[];
}

/** Response of POST /api/reductions/fft-thickness. */
export interface FftThicknessResult {
  thickness_nm: number;
  uncertainty_nm: number | null; // null when the FFT peak's FWHM can't be bracketed
  wavelength_a: number | null;
  /** The scan range used, in the unit of `x_axis`. */
  two_theta_range: [number, number];
  x_axis?: "two_theta_deg" | "q_inv_angstrom" | "q_inv_nm";
  /** Why there is no uncertainty (empty when there is one). */
  uncertainty_note?: string;
  /** The thickness range the Q span and step can resolve: 2π/ΔQ_range and π/dQ. */
  min_resolvable_nm?: number;
  max_resolvable_nm?: number;
  /** The fringe fits of the flanks outside the film and substrate peaks (thickness only from flanks that pass). */
  flanks?: { side: "low" | "high" | "between" | "all"; ok: boolean; thickness_nm: number | null; error_nm: number | null; periods: number; f_stat: number; minima?: number; witnessed?: boolean; why: string }[];
  /** Evenly spaced strong satellites in the range: the bilayer period (nm), else null. */
  superlattice_nm?: number | null;
  /** Q (1/Angstrom) of the strong peaks left out of the flanks. */
  bragg_peaks_q?: number[];
  /** Refraction at low Q: whether the fringes were corrected, with both numbers; `note` is "" around a Bragg peak. */
  refraction?: {
    low_q: boolean;
    applied: boolean;
    critical_q: number | null;
    uncorrected_nm: number | null;
    corrected_nm: number | null;
    note: string;
  };
  fft_magnitude: number[];
  thickness_axis: number[];
  n_points: number;
}

/** The `superlattice` block of a reflectivity-FFT response — null fields when
 *  no bilayer periodicity was detected (`detected: false`, the common case). */
export interface SuperlatticeResult {
  detected: boolean;
  /** "superlattice" | "single_film" (consistent with one film) | "undetermined" | "matlab" (parity mode). */
  verdict?: string;
  /** Why the verdict was reached (or not). */
  reason?: string;
  bilayer_period_nm: number | null;
  total_thickness_nm: number | null;
  n_repeats: number | null;
  sublayer_a_nm: number | null;
  sublayer_b_nm: number | null;
  suppressed_orders: number[];
}

/** Response of POST /api/reductions/reflectivity-fft. */
export interface ReflectivityFftResult {
  thicknesses_nm: number[];
  amplitudes: number[];
  harmonic_labels: string[];
  q_range: [number, number];
  preprocess: string;
  fft_magnitude: number[];
  thickness_axis: number[];
  is_neutron: boolean;
  wavelength_a?: number;
  superlattice: SuperlatticeResult;
  /** Per peak: half the FFT peak width (nm); null where a neighbouring peak prevents it. */
  thickness_uncertainties_nm?: (number | null)[];
  /** What the Q range and step can resolve: [2π/Q range, π/dQ] in nm. */
  thickness_limits_nm?: [number, number];
  /** Peaks outside those limits, left out of the list, with the reason. */
  excluded_peaks?: { thickness_nm: number; reason: string }[];
  /** Peaks at noise level (under `noise_level_factor` x the spectrum's median), not listed as thicknesses. */
  unsupported_peaks?: { thickness_nm: number; level_over_noise: number | null }[];
  noise_level_factor?: number;
  uncertainty_note?: string;
  warnings?: string[];
  /** The refraction correction (default path): the critical edge used and both numbers. */
  refraction?: {
    mode: "auto" | "given" | "off" | "no_edge";
    critical_q: number | null;
    applied: boolean;
    note: string;
    uncorrected_top_nm: number | null;
    corrected_top_nm: number | null;
    points_below_edge_left_out: number;
    /** Strongest peak with Qc 10 % lower / higher (the effect of a wrong Qc). */
    top_nm_at_qc_minus_10pct?: number | null;
    top_nm_at_qc_plus_10pct?: number | null;
  };
  /** Whether the three fringe modes (logR, logRQ4, RQ4) put the same peak first; plain R has no vote. */
  modes?: {
    strongest_peak_nm: Record<string, number | null>;
    agree: boolean;
    agreeing: string[];
    consensus_nm: number | null;
    note: string;
  };
  /** Points with R <= 0 left out of the log modes. */
  n_nonpositive_dropped?: number;
  /** Whether the strongest peak may be called the film thickness (one film, steady under a Q cut), or is only a distance between two interfaces. */
  film_thickness?: {
    claim: "one_film" | "interface_distance";
    film_thickness_nm: number | null;
    strongest_peak_nm: number | null;
    cut_fractions: number[];
    cut_tops_nm: (number | null)[];
    spread_fraction: number | null;
    n_peaks: number;
    reasons: string[];
    message: string | null;
  };
}

// RsmPeak/RsmAnalysisResponse/RsmStrainResponse moved here verbatim from
// lib/types.ts (J2/P1.6b Recode workshop, funding the new `ComputedColumn.
// recode` field without raising that file's TS_MODULE_PINS ceiling) — a
// self-contained RSM-analysis wire-response leaf, same class as the four
// reductions results above; re-exported from lib/types.ts so no import site
// changes (the `export type {...} from "./reductionTypes"` line there).

/** One peak from POST /api/rsm/analyze. Centres/FWHM are `[omega, 2theta]` in
 *  angle space and `[Qx, Qz]` in reciprocal space (null when no Q-space). */
export interface RsmPeak {
  rank: number;
  centre_angle: [number, number];
  centre_Q: [number | null, number | null];
  fwhm_angle: [number, number];
  fwhm_Q: [number | null, number | null];
  amplitude: number;
  background: number;
  classification: string; // "substrate" | "film" | "unknown"
}

/** Response of POST /api/rsm/analyze. */
export interface RsmAnalysisResponse {
  peaks: RsmPeak[];
  n_peaks_found: number;
  intensity_unit: string;
  used_q_space: boolean;
}

/** Response of POST /api/rsm/strain (NaN fields serialize as null).
 *  `warnings` explains a null `eps_parallel`: near-symmetric reflections
 *  (|Qx|/|Qz| below the degeneracy threshold — see calc/rsm.py) carry no
 *  in-plane information, so eps_parallel is refused rather than fabricated
 *  from noise. Empty when nothing was degenerate. */
export interface RsmStrainResponse {
  eps_parallel: number | null;
  eps_perp: number | null;
  a_sub_parallel: number;
  a_sub_perp: number;
  a_film_parallel: number;
  a_film_perp: number;
  relaxation: number | null;
  warnings: string[];
}


export interface PawleyPeak {
  hkl: number[];
  two_theta: number;
  d: number;
  multiplicity: number;
  intensity: number;
}

/** Response of POST /api/reductions/pawley. */
export interface PawleyResult {
  cell: [number, number, number, number, number, number];
  cell_initial: [number, number, number, number, number, number];
  scale: number | null;
  peaks: PawleyPeak[];
  background: number[];
  model: number[];
  residual: number[];
  /** Weighted-profile R-factor; null when undefined (no positive intensity). */
  rwp: number | null;
  /** R_wp of the starting cell, for judging whether the refinement helped. */
  rwp_initial: number | null;
  /** R_wp of the linear background alone: the yardstick for a weak fit. */
  rwp_background: number | null;
  /** The grid step shrank to tolerance (always true when the cell was fixed). */
  converged: boolean;
  /** Grid-search iterations of the final refinement. */
  iterations?: number;
  /** The result came from the start search (a rescaled cell on a broadened profile fitted better than the typed start). */
  start_searched?: boolean;
  /** Which axes moved together. */
  tie: "abc" | "ab" | "none";
  /** Miller-index bound the backend enumerated to (derived from the cell). */
  hkl_max: number;
  /** Reflections inside the fitted 2θ window. */
  n_peaks: number;
}
