// What a scan's x axis is, for the FFT thickness tools: 2θ in degrees, or Q in
// Å⁻¹ or nm⁻¹. Anything else (or an axis whose name and unit do not say) is
// refused, because reading Q as 2θ — or the reverse — gives a plausible,
// wrong thickness. The user may declare an unlabeled axis themselves.

import { xAxisIsTwoThetaDegrees, xChannelIdentity } from "../../../lib/peakTableFit";
import type { DataStruct } from "../../../lib/types";

export type FftXAxis = "two_theta_deg" | "q_inv_angstrom" | "q_inv_nm";

export const FFT_X_AXES: readonly { value: FftXAxis; label: string }[] = [
  { value: "two_theta_deg", label: "2θ (°)" },
  { value: "q_inv_angstrom", label: "Q (Å⁻¹)" },
  { value: "q_inv_nm", label: "Q (nm⁻¹)" },
];

const OTHER_ANGLE = /\b(omega|phi|chi|psi|tilt|rocking)\b|[ωφχψ]/i;
const TWO_THETA = /2\s*-?\s*(theta|θ)|two[_ -]?theta/i;
const Q_LABEL = /(^|[^a-z])q[_ ]?[xyz]?($|[^a-z])|momentum transfer/i;
const PER_ANGSTROM = /^(1\/(å|a|ang|angstrom|angstroms)|(å|a|ang|angstrom|angstroms)(\^?-1|⁻¹))$/;
const PER_NM = /^(1\/(nm|nanometer|nanometre)|(nm|nanometer|nanometre)(\^?-1|⁻¹))$/;

/** The axis this name and unit state, or null when they do not say. */
export function detectFftXAxis(axis: { xLabel: string; xUnit: string }): FftXAxis | null {
  const unit = axis.xUnit.trim().toLowerCase().replace(/\s+/g, "");
  if (Q_LABEL.test(axis.xLabel)) {
    if (PER_ANGSTROM.test(unit)) return "q_inv_angstrom";
    if (PER_NM.test(unit)) return "q_inv_nm";
  }
  if (xAxisIsTwoThetaDegrees(axis) && (TWO_THETA.test(axis.xLabel) || !OTHER_ANGLE.test(axis.xLabel))) {
    return "two_theta_deg";
  }
  return null;
}

/** The axis a run uses (the user's declaration over the file's own say), or why there is none. */
export function fftXAxisOf(d: DataStruct, declared: FftXAxis | null): { kind: FftXAxis } | { problem: string } {
  if (declared) return { kind: declared };
  const id = xChannelIdentity(d, null);
  const kind = detectFftXAxis(id);
  if (kind) return { kind };
  return {
    problem: `The x axis is ${id.xLabel || "unlabeled"} (${id.xUnit || "no unit recorded"}), which is not recognised as 2θ in degrees or Q in Å⁻¹ or nm⁻¹. `
      + "If it is one of those, choose it under X axis; nothing was computed.",
  };
}

/** The range-field label for an axis, e.g. "Q min (Å⁻¹)". */
export function rangeLabel(kind: FftXAxis, edge: "min" | "max"): string {
  return `${kind === "two_theta_deg" ? "2θ" : "Q"} ${edge} (${kind === "two_theta_deg" ? "°" : kind === "q_inv_nm" ? "nm⁻¹" : "Å⁻¹"})`;
}
