// The request bodies of the FFT thickness and reflectivity FFT runs, built in
// one place for the single run (useFftThickness / useReflectivityFft) and the
// batch over worksheets (reductionBatchItems.ts), so the two cannot drift: a batch
// row for the active worksheet sends exactly what the panel's Compute sends.

import type { reflectivityFft, fftThickness } from "../../../lib/api/reductions";
import type { DataStruct } from "../../../lib/types";
import { inverseLength } from "../../../lib/inverseLength";
import { type FftXAxis, detectFftXAxis, fftXAxisOf } from "./xAxisKind";
import { xChannelIdentity } from "../../../lib/peakTableFit";

/** The rows of column `col`'s own scan. A file that stacks several scans (the spin states of a polarized
 *  reflectivity: the parser's `block_rows`) leaves each state's column blank on the other states' rows; those
 *  rows lie before and after the scan and belong to another one. A blank inside the scan stays, for
 *  `gapProblem`, and so does every blank of a file with a single scan. */
export function ownScan(d: DataStruct, col: number): DataStruct {
  const blocks = d.metadata?.block_rows;
  if (!Array.isArray(blocks) || blocks.length < 2) return d;
  const has = (row: readonly number[]): boolean => Number.isFinite(row[col]);
  const from = d.values.findIndex(has);
  let to = d.values.length;
  while (to > 0 && !has(d.values[to - 1])) to -= 1;
  if (from < 0 || (from === 0 && to === d.values.length)) return d;
  return { ...d, time: d.time.slice(from, to), values: d.values.slice(from, to) };
}

/** Why this scan cannot be sent as it is, or null. A blank / NaN cell reaches the
 *  backend as JSON null (a bare 422 naming array positions), and dropping the
 *  row would change the sampling the FFT assumes, so the run is refused with the
 *  count instead. Provisional, owner to confirm: refuse rather than drop. */
export function gapProblem(d: DataStruct, col: number): string | null {
  let bad = 0;
  d.time.forEach((x, i) => {
    if (!Number.isFinite(x) || !Number.isFinite(d.values[i]?.[col])) bad += 1;
  });
  if (d.values.length > 0 && col >= (d.values[0]?.length ?? 0)) return "The selected intensity column no longer exists.";
  return bad === 0 ? null
    : `${bad} of ${d.time.length} rows have a blank or non-finite X or intensity value. Exclude those rows (or filter them out) and run again; nothing was computed.`;
}

export type FftThicknessBody = Parameters<typeof fftThickness>[0];
export type ReflectivityFftBody = Parameters<typeof reflectivityFft>[0];

export interface FftThicknessSettings {
  wavelength: number;
  twoThetaMin: number | null;
  twoThetaMax: number | null;
  windowFn: string;
  maxThicknessNm: number;
  /** What the user declared the x axis to be; null = the file's own say. */
  xAxis: FftXAxis | null;
  /** The axis the range fields were typed in (the panel worksheet's); a batch worksheet on another axis is refused when a range is set. */
  rangeAxis?: FftXAxis | null;
}

/** The worksheet's X (2θ in degrees, or Q) against the intensity in column
 *  `col`; the backend does the range subsetting, in the axis's own unit. Throws
 *  when the axis is neither, so nothing is sent that would be misread. */
export function fftThicknessBody(d: DataStruct, col: number, s: FftThicknessSettings): FftThicknessBody {
  const axis = fftXAxisOf(d, s.xAxis ?? null);
  if ("problem" in axis) throw new Error(axis.problem);
  return {
    two_theta_deg: d.time,
    x_axis: axis.kind,
    intensity: d.values.map((row) => row[col]),
    wavelength_a: axis.kind === "two_theta_deg" ? s.wavelength : undefined,
    two_theta_min: s.twoThetaMin ?? undefined,
    two_theta_max: s.twoThetaMax ?? undefined,
    window: s.windowFn,
    max_thickness_nm: s.maxThicknessNm,
  };
}

export type ReflFftPreprocess = "logR" | "logRQ4" | "R" | "RQ4";

export interface ReflectivityFftSettings {
  isNeutron: boolean;
  wavelength: number;
  xMin: number | null;
  xMax: number | null;
  windowFn: string;
  preprocess: ReflFftPreprocess;
  maxThicknessNm: number;
  peakProminence: number;
  /** "auto" (default): estimate the critical edge; a number in Å⁻¹; "off": no refraction correction. */
  criticalQ: "auto" | "off" | number;
}

export const CRITICAL_Q_PROBLEM = "The critical edge Qc must be a positive number (Å⁻¹); or choose Auto or Off.";

/** Why this refraction setting cannot be sent (a typed Qc that is not a positive number), or null. */
export function criticalQProblem(s: Pick<ReflectivityFftSettings, "criticalQ">): string | null {
  return typeof s.criticalQ === "number" && !(s.criticalQ > 0) ? CRITICAL_Q_PROBLEM : null;
}

// The file's own say on its x axis. `is_neutron` means "x is Q in Å⁻¹" to the
// backend, so a neutron probe (ORSO/NCNR metadata) or a reciprocal-length x
// unit opens checked. Restated from reflectivity/reflFitData rather than
// imported: sharing that module across two lazy chunks splits it into a third
// and grows the eager preload map.
const NM = /nm(⁻¹|\^?-1)|1\/nm/;
export const unitOf = (d: DataStruct | undefined): string => String(d?.metadata?.x_column_unit ?? "").toLowerCase();

export function xIsQ(d: DataStruct | undefined): boolean {
  const unit = unitOf(d);
  return /neutron/i.test(String(d?.metadata?.probe ?? "")) || inverseLength(unit) !== null || NM.test(unit) || /ang|å|a-1|1\/a/.test(unit);
}

/** Why the worksheet's x axis cannot be read the way the panel is set (Q when
 *  `isNeutron`, else 2θ in degrees), or null. A Q scan read as 2θ (or the reverse)
 *  returns a plausible, wrong thickness, so a file that names its axis the other
 *  way, or does not name it, is refused. A neutron probe is Q whatever the unit says. */
export function reflectivityAxisProblem(d: DataStruct, isNeutron: boolean): string | null {
  const id = xChannelIdentity(d, null);
  const kind: FftXAxis | null = detectFftXAxis(id);
  const name = `${id.xLabel || "unlabeled"} (${id.xUnit || "no unit recorded"})`;
  if (isNeutron) {
    return kind === "two_theta_deg" ? `The x axis is ${name}, which reads as 2θ in degrees, but the panel is set to Q. Untick "Neutron (x is Q)" or fix the axis; nothing was computed.` : null;
  }
  if (kind === "q_inv_angstrom" || kind === "q_inv_nm" || /neutron/i.test(String(d.metadata?.probe ?? ""))) {
    return `The x axis is ${name}, which reads as Q, but the panel is set to 2θ. Tick "Neutron (x is Q)"; nothing was computed.`;
  }
  return kind === null
    ? `The x axis is ${name}, which is not recognised as 2θ in degrees. If it is Q, tick "Neutron (x is Q)"; otherwise set the X column's name and unit (2θ, deg); nothing was computed.`
    : null;
}

/** x against the reflectivity in column `col`; a Q axis recorded in nm⁻¹ is
 *  converted to Å⁻¹ (the range bounds, typed in the file's unit, with it). */
export function reflectivityFftBody(d: DataStruct, col: number, s: ReflectivityFftSettings): ReflectivityFftBody {
  const problem = reflectivityAxisProblem(d, s.isNeutron) ?? criticalQProblem(s);
  if (problem) throw new Error(problem);
  const k = s.isNeutron && (inverseLength(unitOf(d)) === "nm" || NM.test(unitOf(d))) ? 0.1 : 1;
  return {
    x: k === 1 ? d.time : d.time.map((q) => q * k),
    reflectivity: d.values.map((row) => row[col]),
    is_neutron: s.isNeutron,
    x_axis: s.isNeutron ? "q_inv_angstrom" : "two_theta_deg", // after the nm⁻¹ → Å⁻¹ rescale above
    wavelength_a: s.isNeutron ? undefined : s.wavelength,
    x_min: s.xMin == null ? undefined : s.xMin * k,
    x_max: s.xMax == null ? undefined : s.xMax * k,
    window: s.windowFn,
    preprocess: s.preprocess,
    max_thickness_nm: s.maxThicknessNm,
    peak_prominence_threshold: s.peakProminence,
    critical_q: s.criticalQ,
  };
}
