// Phase identification: how a confidence level and a candidate read, in one place so the
// window, the saved result and the peak labels say the same thing. Pure.

import type { XrdIdentifiedPhase, XrdMatchCandidate, XrdMatchResult } from "./xrdMatch";

export type PhaseConfidence = XrdIdentifiedPhase["confidence"];

export const CONFIDENCE_LABEL: Readonly<Record<PhaseConfidence, string>> = {
  supported: "Supported",
  tentative: "Tentative",
  ambiguous: "Ambiguous",
  cannot_discriminate: "Cannot discriminate",
};

export const plural = (n: number, noun: string): string => `${n} ${noun}${n === 1 ? "" : "s"}`;

/** "A", "A or B", "A, B or C". */
export const orList = (names: readonly string[]): string =>
  (names.length < 2 ? names.join("") : `${names.slice(0, -1).join(", ")} or ${names[names.length - 1]}`);

/** The candidate's name; a CIF says so, since a built-in phase may have the same one. */
export const candidateName = (c: Pick<XrdMatchCandidate, "name" | "source">): string =>
  (c.source === "structure" ? `${c.name} (CIF)` : c.name);

/** "PbTiO3, (001) planes only" for a single-orientation match. */
export const phaseTitle = (c: Pick<XrdMatchCandidate, "name" | "source" | "orientation">): string =>
  (c.orientation ? `${candidateName(c)}, ${c.orientation} planes only` : candidateName(c));

/** "Gold (111)" for a single-orientation match: tells two orientations of one phase apart. */
export const shortTitle = (p: Pick<XrdMatchCandidate, "name" | "orientation">): string =>
  (p.orientation ? `${p.name} ${p.orientation}` : p.name);

/** A peak label: the phase and the (hkl), with "?" while other candidates fit as well. */
export const phaseLabel = (p: Pick<XrdIdentifiedPhase, "name" | "confidence">, hkl: string): string =>
  `${p.name}${p.confidence === "ambiguous" || p.confidence === "cannot_discriminate" ? "?" : ""}${hkl ? ` ${hkl}` : ""}`;

/** What stands in the way of an answer when no phase was accepted. */
export function noPhaseText(r: XrdMatchResult, wider: { tolerance: number; names: string[] } | null): string {
  if (r.n_peaks === 0) return "Every peak was set aside: nothing is left to identify.";
  if (r.n_peaks === 1) {
    return r.n_candidates > 0
      ? `One peak cannot identify a phase: ${plural(r.n_candidates, "candidate")} ${r.n_candidates === 1 ? "has" : "have"} a line there.`
      : "No candidate has a line at the one peak left.";
  }
  if (wider) return `No phase fits within ±${r.tolerance}°. Within ±${wider.tolerance}° ${orList(wider.names)} would: check the calibration, or raise the tolerance.`;
  return r.texture === "powder"
    ? "No candidate explains these peaks. For an oriented film, set Sample to Textured film."
    : "No candidate explains these peaks.";
}

/** One line on how the result was reached: peaks, candidates, window, what was left out. */
export function runSummary(r: XrdMatchResult): string {
  return [
    `${plural(r.n_peaks, "peak")} against ${plural(r.n_searched, "phase")} in ${r.two_theta_min.toFixed(1)}–${r.two_theta_max.toFixed(1)}°`,
    `±${r.tolerance}°, λ ${r.wavelength.toFixed(5)} Å`,
    ...(r.n_filtered ? [`${r.n_filtered} left out by element`] : []),
    ...(r.n_peaks_outside ? [`${plural(r.n_peaks_outside, "peak")} outside the scan`] : []),
    ...(r.skipped.length ? [`not searched: ${r.skipped.map((s) => `${s.name} (${s.reason})`).join(", ")}`] : []),
    ...r.notes,
  ].join(" · ");
}
