// Phase identification ▸ inputs: where the peaks come from, what makes a request
// impossible, and the request itself. Pure: no React, no store, no fetch.

import { latticePreset } from "../../../lib/crystalStructure";
import type { PeakTable } from "../../../lib/peakTable";
import { includedPeaks, peakTableXIsDegrees } from "../../../lib/peakTableFit";
import type { Peak } from "../../../lib/types";
import type { xrdMatch } from "../../../lib/api/reductions";
import type { XrdMatchPattern, XrdMatchRequest, XrdMatchStructure } from "../../../lib/xrdMatch";
import { xAxisIsUnnamed } from "../../../lib/unnamedAxis";
import { parsePeakList } from "../../../lib/xrdIndex";
import type { StructurePreset } from "../../../store/crystalStructures";

/** One observed peak: 2θ (°), its fitted 1σ (°) and its intensity, where known. */
export interface PeakRow { twoTheta: number; sigma: number | null; intensity: number | null }

export type PeakSourceKind = "fitted" | "plot" | "typed";
export type ShiftKind = NonNullable<XrdMatchRequest["shift"]>;
export type Texture = NonNullable<XrdMatchRequest["texture"]>;

/** The route's cap (calc/xrd_search.MAX_SEARCH_PEAKS). */
export const MAX_PEAKS = 200;

export interface PhaseIdSettings {
  wavelength: string;
  tolerance: string;
  texture: Texture;
  shift: ShiftKind;
  maxShift: string;
  /** "" = none; else a name of the substrate table. */
  substrate: string;
  /** "" = any; else the elements the sample may contain. */
  elements: string;
  builtin: boolean;
  /** Reference sticks on the graph are candidates. */
  sticks: boolean;
}

export const DEFAULT_SETTINGS: Omit<PhaseIdSettings, "wavelength"> = {
  tolerance: "0.2", texture: "powder", shift: "none", maxShift: "0.2", substrate: "", elements: "", builtin: true, sticks: true,
};

const positive = (v: number | null | undefined): v is number => typeof v === "number" && Number.isFinite(v) && v > 0;

/** The included fitted peaks. Areas are the intensities when every peak has one (what a
 *  computed pattern predicts), else heights: one kind for the whole list, never mixed. */
export function fittedRows(table: PeakTable | null | undefined): PeakRow[] {
  if (!table) return [];
  const rows = includedPeaks(table);
  const areas = rows.every((p) => positive(p.area));
  return rows.map((p) => {
    const i = areas ? p.area : p.height;
    return { twoTheta: p.center, sigma: positive(p.centerErr) ? p.centerErr : null, intensity: positive(i) ? i : null };
  });
}

/** The file says nothing about its x column (a header-less .xy: "Col1", no unit) and the
 *  values could be 2θ. Only then may the user state it; a named axis is taken at its word. */
export function axisIsUnnamed(axis: { xLabel: string; xUnit: string }, range: { min: number; max: number } | null): boolean {
  return xAxisIsUnnamed(axis) && !!range && range.min >= 0 && range.max > 0 && range.max <= 180;
}

/** Why the fitted table cannot be used, or null. `axisConfirmed`: the user said x is 2θ. */
export function fittedProblem(table: PeakTable | null | undefined, matchesData: boolean, axisConfirmed = false): string | null {
  if (!table) return "No fitted peaks on this worksheet.";
  if (!matchesData) return "The data changed since the peaks were fitted: fit them again.";
  if (!axisConfirmed && !peakTableXIsDegrees(table)) return "The peaks were fitted on an axis that is not 2θ in degrees.";
  return includedPeaks(table).length === 0 ? "Every fitted peak is excluded." : null;
}

export const foundRows = (peaks: readonly Peak[]): PeakRow[] =>
  peaks.filter((p) => Number.isFinite(p.center) && p.height > 0)
    .map((p) => ({ twoTheta: p.center, sigma: null, intensity: p.height }))
    .sort((a, b) => a.twoTheta - b.twoTheta);

export function typedRows(text: string): { rows: PeakRow[]; problem: string | null } {
  const parsed = parsePeakList(text);
  return "problem" in parsed
    ? { rows: [], problem: parsed.problem }
    : { rows: parsed.peaks.map((twoTheta) => ({ twoTheta, sigma: null, intensity: null })), problem: null };
}

/** "Sr, Ti O" -> ["Sr","Ti","O"]; a token that is not shaped like a symbol is the problem. */
export function parseElements(text: string): { elements: string[]; problem: string | null } {
  const tokens = text.split(/[\s,;]+/).filter(Boolean);
  const bad = tokens.find((t) => !/^[A-Za-z]{1,2}$/.test(t));
  if (bad) return { elements: [], problem: `"${bad}" is not an element symbol.` };
  return { elements: [...new Set(tokens.map((t) => t[0]!.toUpperCase() + t.slice(1).toLowerCase()))], problem: null };
}

/** An imported CIF as a candidate, or why it cannot be one. Without the full atom list only
 *  its line positions are known. */
export function structureOf(s: StructurePreset): { structure: XrdMatchStructure } | { problem: string } {
  const p = latticePreset(s);
  if ("error" in p) return { problem: p.error };
  const atoms = (s.cell_atoms ?? []).flatMap((a) =>
    a.x == null || a.y == null || a.z == null ? [] : [{ symbol: a.symbol, x: a.x, y: a.y, z: a.z, occupancy: a.occupancy }]);
  return { structure: {
    name: s.name.slice(0, 120), formula: s.formula.slice(0, 200), cell: p.cell, centering: p.centering ?? "P", atoms,
  } };
}

/** What a CIF candidate lacks, or null when it has everything. */
export const structureNote = (s: StructurePreset): string | null =>
  s.cell_atoms ? null : `positions only: ${s.cell_atoms_problem ?? "no atom positions"}`;

export interface RequestParts {
  rows: readonly PeakRow[];
  /** Indices of `rows` the user took out. */
  off: ReadonlySet<number>;
  settings: PhaseIdSettings;
  range: { min: number; max: number };
  ka2: number | null;
  patterns: XrdMatchPattern[];
  structures: XrdMatchStructure[];
}

/** Why the settings cannot be sent, or null. */
export function settingsProblem(s: PhaseIdSettings): string | null {
  const lambda = Number(s.wavelength);
  if (!(lambda >= 0.2 && lambda <= 10)) return "Wavelength must be between 0.2 and 10 Å.";
  const tol = s.tolerance.trim() === "" ? NaN : Number(s.tolerance);
  if (!(tol >= 0 && tol <= 5)) return "Tolerance must be between 0 and 5° 2θ.";
  const shift = s.maxShift.trim() === "" ? NaN : Number(s.maxShift);
  if (s.shift !== "none" && !(shift > 0 && shift <= 2)) return "The largest shift must be above 0 and at most 2° 2θ.";
  return parseElements(s.elements).problem;
}

/** The peaks inside the scan that will be used. */
export const usedPeaks = (rows: readonly PeakRow[], off: ReadonlySet<number>): number =>
  rows.reduce((n, _r, i) => n + (off.has(i) ? 0 : 1), 0);

export function buildRequest(p: RequestParts): Parameters<typeof xrdMatch>[0] {
  const s = p.settings;
  // One intensity per peak, or none at all: the route has no "unknown" for one of them.
  const intensities = p.rows.every((r) => r.intensity !== null) ? p.rows.map((r) => r.intensity!) : null;
  return {
    peaks: p.rows.map((r) => r.twoTheta),
    ...(intensities ? { intensities } : {}),
    ...(p.rows.some((r) => r.sigma !== null) ? { sigmas: p.rows.map((r) => r.sigma) } : {}),
    wavelength: Number(s.wavelength),
    ...(p.ka2 !== null && intensities ? { ka2_wavelength: p.ka2 } : {}),
    tolerance: Number(s.tolerance),
    two_theta_min: Math.max(0, p.range.min),
    two_theta_max: Math.min(180, p.range.max),
    patterns: p.patterns,
    structures: p.structures,
    include_builtin: s.builtin,
    elements: parseElements(s.elements).elements,
    // One matching peak identifies nothing: it stays unexplained instead.
    min_matched: 2,
    shift: s.shift,
    max_shift: s.shift === "none" ? 0.2 : Number(s.maxShift),
    texture: s.texture,
    substrates: s.substrate ? [s.substrate] : [],
    exclude_peaks: [...p.off].sort((a, b) => a - b),
  };
}
