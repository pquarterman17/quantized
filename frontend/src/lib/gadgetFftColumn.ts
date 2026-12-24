// The plot FFT gadget's spectrum column: its label and unit for each output.
// Pure. Mirrors the backend's PSD units (calc/spectral_workbench._psd_unit):
// density is power per frequency unit, y² times the X unit; power ("spectrum")
// is y² per bin. The magnitude spectrum keeps the label and (blank) unit it
// always had.

import type { FftSpectralResult } from "./api";

export type GadgetFftOutput = "magnitude" | "psd" | "power";

/** The request fields for an output (magnitude is the route default and sends nothing extra). */
export function fftRequestFor(output: GadgetFftOutput): { output_type?: "psd"; scaling?: "spectrum" } {
  if (output === "psd") return { output_type: "psd" };
  if (output === "power") return { output_type: "psd", scaling: "spectrum" };
  return {};
}

/** Label and unit of the column a result commits as. */
export function fftColumnOf(r: Pick<FftSpectralResult, "magnitude" | "psd" | "scaling">, yUnit: string, xUnit: string): { label: string; unit: string; values: (number | null)[] | undefined } {
  if (r.magnitude) return { label: "magnitude", unit: "", values: r.magnitude };
  if (r.psd) {
    const y = yUnit.trim();
    const x = xUnit.trim();
    if (r.scaling === "spectrum") return { label: "power", unit: y ? `${y}²` : "", values: r.psd };
    return { label: "psd", unit: y ? (x ? `${y}²·${x}` : `${y}²`) : "", values: r.psd };
  }
  return { label: "phase", unit: "", values: undefined };
}

/** The output a result was computed as, for provenance (absent = the default magnitude). */
export const fftOutputOf = (r: Pick<FftSpectralResult, "magnitude" | "psd" | "scaling">): GadgetFftOutput =>
  r.psd ? (r.scaling === "spectrum" ? "power" : "psd") : "magnitude";

/** The frequency axis of a spectrum of an X in `xUnit` (as calc/spectral_workbench labels it). */
export function fftAxisOf(xUnit: string): { x_column_name: string; x_column_unit: string } {
  const u = xUnit.trim();
  const inverse = /^(.+?)(\^-1|⁻¹|-1)$/.exec(u)?.[1]?.trim();
  const unit = !u ? "" : u.startsWith("1/") && u.length > 2 ? u.slice(2) : (inverse ?? `1/${u}`);
  return { x_column_name: "Frequency", x_column_unit: unit };
}

/** Why an FFT of this ascending X would be wrong, or null. The transform takes
 *  its sampling rate from the median step, so an uneven X moves and weakens peaks. */
export function fftSpacingProblem(x: readonly number[]): string | null {
  const steps = x.slice(1).map((v, i) => v - x[i]!);
  const median = [...steps].sort((a, b) => a - b)[Math.floor(steps.length / 2)] ?? 0;
  if (median > 0 && steps.every((d) => Math.abs(d - median) <= 0.01 * median)) return null;
  return "FFT needs evenly spaced X in the region (steps differ by more than 1%); use Signal Processing with resampling";
}
