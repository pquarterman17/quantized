// Shared fixtures of the phase identification tests: answers shaped like
// calc/phase_match.match_phases (values illustrative, not physics).

import type { DataStruct } from "../../../lib/types";
import type { XrdIdentifiedPhase, XrdMatchCandidate, XrdMatchResult } from "../../../lib/xrdMatch";
import { useApp } from "../../../store/useApp";

export const META = { x_column_long: "2Theta", x_column_unit: "deg" };

export const scan = (metadata: Record<string, unknown>): DataStruct => ({
  time: [20, 40, 60, 80], values: [[1], [2], [3], [4]], labels: ["I"], units: ["cps"], metadata,
});

export const candidate = (name: string, over: Partial<XrdMatchCandidate> = {}): XrdMatchCandidate => ({
  name, source: "builtin", formula: name, absences: "structure factor", intensity_basis: "computed", wavelength_assumed: false,
  orientation: null, fom: 0.95, f_obs: 1, f_ref: 1, position_term: 0.95, intensity_term: null, shift: 0,
  n_matched: 2, n_peaks: 3, n_strong_lines: 3, n_strong_observed: 2, n_reference_lines: 4, n_hidden: 0,
  expected_by_chance: 0.05, chance: 0.001, mean_abs_delta: 0.02,
  matches: [
    { peak_index: 0, two_theta: 42.9, ref_two_theta: 42.92, delta: -0.02, label: "(200)", obs_intensity: 50, ref_intensity: 100 },
    { peak_index: 1, two_theta: 62.35, ref_two_theta: 62.3, delta: 0.05, label: "(220)", obs_intensity: 25, ref_intensity: 45 },
  ],
  missing_strong: [{ two_theta: 78.6, label: "(222)", ref_intensity: 12 }],
  lines: [
    { two_theta: 42.92, label: "(200)", ref_intensity: 100 }, { two_theta: 62.3, label: "(220)", ref_intensity: 45 },
    { two_theta: 74.7, label: "(311)", ref_intensity: 4 },
  ],
  ...over,
});

export const phase = (name: string, over: Partial<XrdIdentifiedPhase> = {}): XrdIdentifiedPhase => ({
  ...candidate(name), step: 1, confidence: "supported", reasons: [], ties: [], alternatives: [], duplicates: [], ...over,
});

export const answerOf = (over: Partial<XrdMatchResult> = {}): XrdMatchResult => ({
  wavelength: 1.5406, tolerance: 0.2, two_theta_min: 20, two_theta_max: 80, peak_unit: "two_theta", min_fom: 0.2,
  texture: "powder", shift_kind: "none", n_peaks: 3, n_peaks_outside: 0, n_candidates: 2, n_searched: 52, n_filtered: 0,
  ranked: [candidate("MgO"), candidate("NiO", { fom: 0.31 })], phases: [phase("MgO")],
  unexplained: [{ index: 2, two_theta: 33.3, d: 2.69, intensity: 5 }], excluded: [], skipped: [], notes: [], ...over,
});

export function openPattern(metadata: Record<string, unknown> = { ...META, wavelength_a: 1.5406 }, over: Record<string, unknown> = {}): void {
  useApp.setState({
    datasets: [{ id: "d1", name: "film.xy", data: scan(metadata), ...over }],
    activeId: "d1", xKey: null, refLines: [], annotations: [], analysisResults: [], history: [], future: [], historySuppressed: false,
  });
}
