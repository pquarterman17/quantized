// Combine scans window: the pure model (rows the user edits -> the recorded
// params, and what to show for each row). No React, no network.

import { inverseLength } from "../../../lib/inverseLength";
import type { CombineInput, CombineOptions, CombineParams, CombineScanSpec } from "../../../lib/transformCombine";
import { DEFAULT_COMBINE_OPTIONS, fileExposure } from "../../../lib/transformCombine";
import { declaredSpin } from "../../../lib/declaredSpin";
import { measuredAnalysisData } from "../../../lib/measuredCut";
import type { Dataset } from "../../../lib/types";

export type Role = "scan" | "background";

export interface Row {
  id: string;
  name: string;
  role: Role;
  /** Typed count time (or monitor) text; "" = read it from the file. */
  exposure: string;
  /** The scale: typed when `fit` is off, the fitted one is shown when it is on. */
  scale: string;
  fit: boolean;
  /** "none", "all" (every background, averaged) or the id of one background row. */
  bg: string;
}

const BG_NAME = /(^|[^a-z])(bg|bkg|background|blank|dark|empty|offset)([^a-z]|$)/i;

/** A name that looks like a background. Only ever a suggestion. */
export const looksLikeBackground = (name: string): boolean => BG_NAME.test(name);

export function xRange(d: Dataset): [number, number] {
  let lo = Infinity;
  let hi = -Infinity;
  for (const v of d.data.time) if (Number.isFinite(v)) { lo = Math.min(lo, v); hi = Math.max(hi, v); }
  return [lo, hi];
}

/** The columns ticked when the window opens. A column with neither error bars nor a count time cannot be joined
 *  (an angle or a model curve beside R), so it starts unticked; with no other column every one stays ticked. */
export function defaultChannels(picked: readonly Dataset[], columns: readonly string[]): string[] {
  const usable = columns.filter((label) =>
    picked.every((d) => {
      const ch = d.data.labels.indexOf(label);
      return (d.errorRoles ?? []).some((b) => b.axis === "y" && b.target === ch) || fileExposure(d.data.metadata, d.data.time.length) !== null;
    }),
  );
  return usable.length ? usable : [...columns];
}

/** Whether the joined columns are cross sections of ONE measurement (R++ and R--): each says its spin, by its label or the
 *  file's `polarization`, and not all the same one. Then one scale per scan serves them all. */
export function crossSections(d: Dataset | undefined, channels: readonly string[]): boolean {
  const spins = channels.map((c) => declaredSpin(d?.data.metadata, c));
  return spins.every((s) => s !== null) && new Set(spins).size > 1;
}

/** The options with "One scale for all cross sections" settled: the user's choice, else on for cross sections; absent
 *  with one column, where there is nothing to share. */
export function withSharedScale(o: CombineOptions, d: Dataset | undefined, channels: readonly string[]): CombineOptions {
  const { sharedScale, ...rest } = o;
  return channels.length > 1 ? { ...rest, sharedScale: sharedScale ?? crossSections(d, channels) } : rest;
}

/** Rows for the picked datasets, sorted by where their x range starts. */
export function initialRows(picked: readonly Dataset[]): Row[] {
  return [...picked]
    .sort((a, b) => xRange(a)[0] - xRange(b)[0])
    .map((d) => ({ id: d.id, name: d.name, role: "scan" as Role, exposure: "", scale: "", fit: true, bg: "none" }));
}

/** What the file says about the count time, as text ("" when it says nothing). */
export function fileTimeText(d: Dataset | undefined): string {
  if (!d) return "";
  const t = fileExposure(d.data.metadata, d.data.time.length);
  return typeof t === "number" ? String(t) : Array.isArray(t) ? "varies" : "";
}

const num = (t: string): number | null => {
  const v = Number(t);
  return t.trim() !== "" && Number.isFinite(v) ? v : null;
};

/** What a dataset puts into the joined curve: its ANALYSIS rows (excluded and filtered rows are out), as Save and the replay
 *  read them, so the curve on show is the curve that is saved. */
export const combineInput = (d: Dataset): CombineInput => ({ name: d.name, data: measuredAnalysisData(d) ?? d.data, errorRoles: d.errorRoles });

/** The numbers of the options row as typed ("" = not set). */
export interface Typed {
  directBeam: string;
  bgFactor: string;
}
export const NOTHING_TYPED: Typed = { directBeam: "", bgFactor: "1" };

/** The first typed value that cannot be used, in words, or null. A value that is not usable is never replaced by the file's or
 *  the fitted one behind the user's back. */
export function typedProblem(rows: readonly Row[], typed: Typed, normalize: boolean): string | null {
  const positive = (t: string): boolean => { const v = num(t); return v !== null && v > 0; };
  for (const r of rows) {
    if (r.exposure.trim() !== "" && !positive(r.exposure)) return `${r.name}: the count time "${r.exposure.trim()}" is not a number above 0.`;
    if (r.role === "scan" && !r.fit && !positive(r.scale)) {
      return r.scale.trim() === "" ? `${r.name}: type a scale, or tick Fit.` : `${r.name}: the scale "${r.scale.trim()}" is not a number above 0.`;
    }
  }
  if (!normalize && typed.directBeam.trim() !== "" && !positive(typed.directBeam)) return `The direct beam "${typed.directBeam.trim()}" is not a number above 0.`;
  const used = rows.some((r) => r.role === "background") && rows.some((r) => r.role === "scan" && r.bg !== "none");
  const factor = num(typed.bgFactor);
  if (used && (factor === null || factor < 0)) return typed.bgFactor.trim() === "" ? "Type the background factor (1 = as measured)." : `The background factor "${typed.bgFactor.trim()}" is not a number of 0 or more.`;
  return null;
}

/** The options with the typed numbers in them. */
export const withTyped = (o: CombineOptions, typed: Typed): CombineOptions => ({ ...o, divideBy: num(typed.directBeam), bgFactor: num(typed.bgFactor) ?? 1 });

/** The recorded params: the first scan is the primary, `with` lists the other scans then the backgrounds. */
export function buildParams(rows: readonly Row[], options: CombineOptions, channels: readonly string[]): { params: CombineParams; primaryId: string } | null {
  const scans = rows.filter((r) => r.role === "scan");
  const bgs = rows.filter((r) => r.role === "background");
  if (!scans.length) return null;
  const bgIndex = (r: Row): number[] => (r.bg === "all" ? bgs.map((_, i) => i) : r.bg === "none" ? [] : bgs.some((b) => b.id === r.bg) ? [bgs.findIndex((b) => b.id === r.bg)] : []);
  const spec = (r: Row): CombineScanSpec => ({ exposure: num(r.exposure), scale: r.fit ? null : num(r.scale), bg: r.role === "scan" ? bgIndex(r) : [] });
  const ordered = [...scans, ...bgs];
  return {
    primaryId: scans[0].id,
    params: {
      op: "combine", channels: [...channels], nScans: scans.length, specs: ordered.map(spec), unitsConverted: true, options,
      with: ordered.slice(1).map((r) => ({ id: r.id, name: r.name })),
    },
  };
}

/** What x is, only when the file says so; "" otherwise (the user is asked, nothing is guessed). */
export function geometryDefaults(d: Dataset | undefined): Pick<CombineOptions, "xMode" | "wavelength"> & { angular: boolean } {
  const unit = String(d?.data.metadata["x_column_unit"] ?? "");
  const name = String(d?.data.metadata["x_column_name"] ?? "");
  const q = inverseLength(unit) !== null;
  const angular = q || /deg|°/i.test(unit);
  const wl = d?.data.metadata["wavelength_a"];
  return {
    angular,
    xMode: q ? "q" : /2.?theta|2θ/i.test(name) ? "two_theta" : /^(theta|omega|ω|θ)$/i.test(name.trim()) ? "theta" : "",
    wavelength: typeof wl === "number" && wl > 0 ? wl : null,
  };
}

export const defaultOptions = (d: Dataset | undefined): CombineOptions => {
  const g = geometryDefaults(d);
  return { ...DEFAULT_COMBINE_OPTIONS, xMode: g.xMode, wavelength: g.wavelength };
};
