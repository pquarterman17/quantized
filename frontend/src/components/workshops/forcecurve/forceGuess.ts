// What a force file's columns probably are, from their names and units only
// (pure). A guess seeds the pickers; the user can change every one, and nothing
// else is guessed: a unit that is not recognised stays blank so the panel asks.

import type { PickColumn } from "../analysisextras/columnPicks";

export type ForceLayout = "trace" | "columns";

export interface ForcePicks {
  z: number;
  defl: number;
  /** The retract's own deflection column (a file that stores a column per direction); null = one trace. */
  retract: number | null;
  layout: ForceLayout;
}

const Z_NAME = /^(z\b|z[\s_-]*(sens|sensor|piezo|pos|position|height)|zsn?s?r|height\s*sensor|ramp)/i;
const DEFL_NAME = /defl|normal\s*force|force|lateral|vert/i;
const FORWARD = /forward|extend|approach|trace\b/i;

/** Swap the direction word of a column name for its partner ("... forward" -> "... backward"). */
function partnerName(label: string): string | null {
  const swaps: [RegExp, string][] = [[/forward/i, "backward"], [/extend/i, "retract"], [/approach/i, "retract"], [/trace\b/i, "retrace"]];
  for (const [re, to] of swaps) {
    if (re.test(label)) {
      return label.replace(re, (m) => (m[0] === m[0]!.toUpperCase() ? to[0]!.toUpperCase() + to.slice(1) : to));
    }
  }
  return null;
}

/** The Z column that column `index` is drawn against, on a sheet whose lines keep their own Z
 *  (a WSxM file whose directions differ: `column_designations` marks each further Z "X"); null
 *  when the sheet says nothing of the kind, -1 for the sheet's own X axis. */
export function ownZ(metadata: Record<string, unknown> | undefined, columns: readonly PickColumn[], index: number): number | null {
  const marks = metadata?.["column_designations"] as Record<string, unknown> | undefined;
  if (!metadata?.["wsxm_curves"] || !marks) return null;
  const xs = columns.filter((c) => c.index >= 0 && c.index < index && marks[c.label] === "X");
  return xs.length ? xs[xs.length - 1]!.index : -1;
}

/** The retract's own Z column, when the Z picked is the approach's own and the retract's differs. */
export function retractZ(metadata: Record<string, unknown> | undefined, columns: readonly PickColumn[], z: number, defl: number, retract: number | null): number | null {
  if (retract === null) return null;
  const a = ownZ(metadata, columns, defl);
  const r = ownZ(metadata, columns, retract);
  return a === null || r === null || a === r || z !== a ? null : r;
}

/** Z and deflection picks, and a retract column when the file keeps one per direction. */
export function guessForcePicks(columns: readonly PickColumn[], metadata?: Record<string, unknown>): ForcePicks {
  const named = (re: RegExp, skip: number[] = []): number | undefined =>
    columns.find((c) => c.index >= 0 && !skip.includes(c.index) && re.test(c.label))?.index;
  const zNamed = named(Z_NAME);
  const z = zNamed ?? -1; // the X axis of a file that stores Z as its axis (WSxM); else the user picks
  const values = columns.filter((c) => c.index >= 0);
  const defl = named(DEFL_NAME, zNamed === undefined ? [] : [zNamed]) ?? values.find((c) => c.index !== zNamed)?.index ?? 0;
  const label = columns.find((c) => c.index === defl)?.label ?? "";
  if (FORWARD.test(label)) {
    const partner = partnerName(label);
    const found = partner ? columns.find((c) => c.index >= 0 && c.label.toLowerCase() === partner.toLowerCase()) : undefined;
    if (found) return { z: ownZ(metadata, columns, defl) ?? z, defl, retract: found.index, layout: "columns" };
  }
  return { z, defl, retract: null, layout: "trace" };
}

export const Z_UNITS = ["nm", "\u00b5m", "\u00c5", "m"] as const;
export const DEFL_UNITS = ["V", "mV", "nm", "\u00b5m", "m", "nN", "pN"] as const;

/** Units some exports spell out. */
const SPELLED: Record<string, string> = {
  volt: "V", volts: "V", millivolt: "mV", millivolts: "mV", micrometre: "\u00b5m", micrometres: "\u00b5m", angstroms: "\u00c5", nanometer: "nm", nanometers: "nm", nanometre: "nm", nanometres: "nm",
  micron: "\u00b5m", microns: "\u00b5m", micrometer: "\u00b5m", micrometers: "\u00b5m", nanonewton: "nN", nanonewtons: "nN",
};

/** A unit a picker offers, or "" when the file's unit is not one of them (the panel then asks). */
export function knownUnit(unit: string, allowed: readonly string[]): string {
  const raw = unit.trim();
  const word = SPELLED[raw.toLowerCase()];
  if (word) return allowed.find((a) => a === word) ?? "";
  const u = /^[u\u03bc\u00b5]m$/.test(raw) ? "\u00b5m" : /^(a|ang|angstrom|\u00c5|\u212b)$/i.test(raw) ? "\u00c5" : raw;
  return allowed.find((a) => a === u) ?? allowed.find((a) => a.toLowerCase() === u.toLowerCase()) ?? "";
}

/** The unit to analyse a column in: the picker's spelling of the file's unit, else the file's own
 *  string (the backend reads N, pm, uV ... and refuses what it does not know, so a unit the list
 *  lacks is never read as another one). `fallback` only when the column states none. */
export function columnUnit(unit: string, allowed: readonly string[], fallback: string): string {
  return unit.trim() ? knownUnit(unit, allowed) || unit.trim() : fallback;
}

/** The unit for a column picked after another one: a column that states the same unit as the one before (`from`)
 *  keeps the unit set for that (the user may have corrected it); any other brings its own. */
export function followUnit(unit: string, from: string, set: string, allowed: readonly string[], fallback: string): string {
  return unit.trim() !== "" && unit.trim() === from.trim() ? set : columnUnit(unit, allowed, fallback);
}

/** Why an approach and a retract cannot share one deflection unit, or null. One unit is sent for both; when the user
 *  set another than the approach column states, that is their statement for both and is not questioned. */
export function retractUnitProblem(defl: string, retract: string, set: string): string | null {
  const a = columnUnit(defl, DEFL_UNITS, ""), r = columnUnit(retract, DEFL_UNITS, "");
  if (!a || !r || a === r || set !== a) return null;
  return `The approach is in ${a} and the retract in ${r}: pick two columns in one unit.`;
}

export interface ForcePair { defl: number; retract: number; label: string }

/** Every forward/backward (extend/retract) column pair of a worksheet, in column order. */
export function forcePairs(columns: readonly PickColumn[]): ForcePair[] {
  const out: ForcePair[] = [];
  for (const c of columns) {
    if (c.index < 0 || !FORWARD.test(c.label)) continue;
    const partner = partnerName(c.label);
    const found = partner ? columns.find((o) => o.index >= 0 && o.label.toLowerCase() === partner.toLowerCase()) : undefined;
    if (found) out.push({ defl: c.index, retract: found.index, label: c.label.replace(/\s*(forward|extend|approach|trace)\s*$/i, "").trim() || c.label });
  }
  return out;
}
