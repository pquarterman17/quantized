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

/** The evenly spaced grid to transform an ascending X on, or null when X is too
 *  uneven for that. The sampling rate then comes from the mean step, so jitter and
 *  rounded X are accepted (no row more than 20% of a step off the grid); a missing
 *  row puts some row at least half a step off and is refused. The spectral routes
 *  use the same rule (calc/spectral_grid.py `even_grid`): change both together. */
export function fftEvenGrid(x: readonly number[]): number[] | null {
  const first = x[0] ?? 0;
  const step = ((x[x.length - 1] ?? 0) - first) / (x.length - 1);
  if (!(step > 0) || !Number.isFinite(step)) return null;
  const grid = x.map((_, i) => first + i * step);
  return x.every((v, i) => Math.abs(v - grid[i]!) <= 0.2 * step) ? grid : null;
}

export const FFT_UNEVEN_X = "FFT needs evenly spaced X in the region (a gap, or uneven steps); use Signal Processing with resampling";
