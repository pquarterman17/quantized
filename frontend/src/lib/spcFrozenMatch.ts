// Do frozen control limits belong to the measurement on screen? (SCIENTIFIC_CORRECTNESS_AND_GUI_FOLLOWUP_PLAN SC3)
//
// A frozen limit set (version 2) records the measured column's name and unit. It applies on its own only to a column
// with that name in that unit. Another name, or a set that never recorded its measurement (version 1), waits for the
// user to say it is the same measurement (`SpcApplied`, saved with the analysis). Another unit is refused, unless
// calc/units.py can convert it: the converted numbers are kept BESIDE the frozen ones, which never change.
// Pure: no store, no React.

import type { FrozenLimitSet } from "./api/statsTestsSpc";
import { normalizeUnit } from "./errorUnitEvidence";
import { columnDisplayName } from "./statschooser";
import type { DataStruct } from "./types";

export type SpcMeasurement = {
  name: string;
  unit: string;
  /** Another column of the sheet has the same name and unit, so the name does not say which one is meant. */
  ambiguous?: true;
};

type LimitNumbers = { center: number; sigma_hat: number; dispersion_mean: number | null };

/** The user's statement that the frozen limits belong to this measurement. */
export type SpcApplied = {
  name: string;
  unit: string;
  /** The frozen numbers in `unit`, when the set was frozen in another one. */
  converted?: LimitNumbers;
};

export type FrozenMatch =
  | { status: "same" | "confirmed" | "converted" }
  | { status: "confirm" | "convert" | "refuse"; reason: string };

export function measurementOf(data: DataStruct, column: number): SpcMeasurement {
  const unitAt = (c: number): string => String((c < 0 ? data.metadata?.["x_column_unit"] : data.units[c]) ?? "").trim();
  const nameAt = (c: number): string => columnDisplayName(data, c).trim();
  const name = nameAt(column), unit = unitAt(column);
  const twin = data.labels.some((_, c) => c !== column && nameAt(c) === name && normalizeUnit(unitAt(c)) === normalizeUnit(unit));
  return { name, unit, ...(twin ? { ambiguous: true } : {}) };
}

/** "thickness (nm)", or "thickness (no unit)". */
export const measurementText = (m: { name: string; unit: string }): string => `${m.name} (${m.unit || "no unit"})`;

/** The spellings (after `normalizeUnit`, which keeps the letter case: mT is not MT) that calc/units.py converts, by family. */
const CONVERTIBLE: readonly Readonly<Record<string, string>>[] = [
  { nm: "nm", um: "um", mm: "mm", cm: "cm", m: "m", "Å": "ang" },
  { Oe: "Oe", T: "T", mT: "mT", "A/m": "A/m" },
  { emu: "emu", memu: "memu", Am2: "A_m2", "J/T": "J/T" },
  { "°": "deg", rad: "rad" },
  { K: "K", "°C": "C", "°F": "F" },
];

/** The backend's names for two different but convertible units, or null. */
export function convertiblePair(from: string, to: string): { from: string; to: string } | null {
  const a = normalizeUnit(from), b = normalizeUnit(to);
  if (a === null || b === null || a === b) return null;
  const family = CONVERTIBLE.find((f) => Object.hasOwn(f, a) && Object.hasOwn(f, b));
  return family ? { from: family[a], to: family[b] } : null;
}

/** What to convert, and the limit numbers from the answer. 0 and 1 give the scale, so sigma stays right for °C and °F too. */
export const conversionInput = (set: LimitNumbers): number[] => [0, 1, set.center];
export function convertedLimits(set: LimitNumbers, result: unknown): LimitNumbers | null {
  if (!Array.isArray(result) || result.length !== 3 || !result.every((v) => typeof v === "number" && Number.isFinite(v))) return null;
  const [zero, one, center] = result as number[];
  const scale = one - zero;
  if (!(scale > 0) || !(set.sigma_hat * scale > 0)) return null;
  return { center, sigma_hat: set.sigma_hat * scale, dispersion_mean: set.dispersion_mean === null ? null : set.dispersion_mean * scale };
}

/** Both units are known, and they are not the same one. */
const differentUnits = (from: string, to: string): boolean => {
  const a = normalizeUnit(from), b = normalizeUnit(to);
  return a !== null && b !== null && a !== b;
};

/** The same name in the same unit (a blank unit only equals a blank one). */
export const sameMeasurement = (a: { name: string; unit: string }, b: { name: string; unit: string }): boolean =>
  a.name === b.name && normalizeUnit(a.unit) === normalizeUnit(b.unit);

/** May this set be applied to `now`, and if not, what is missing? */
export function matchFrozen(set: FrozenLimitSet, applied: SpcApplied | undefined, now: SpcMeasurement): FrozenMatch {
  if (now.ambiguous) return { status: "refuse", reason: `Two columns are named ${measurementText(now)}; rename one, so that the frozen limits can name theirs.` };
  const stated = applied !== undefined && sameMeasurement(applied, now);
  const from = set.measured;
  if (!from) {
    if (applied && differentUnits(applied.unit, now.unit)) {
      return { status: "refuse", reason: `You confirmed these limits for ${measurementText(applied)}, and this run measures ${measurementText(now)}. Compute a new baseline.` };
    }
    return stated ? { status: "confirmed" }
      : { status: "confirm", reason: `These limits were frozen before the measurement was recorded. Confirm that they belong to ${measurementText(now)}.` };
  }
  if (differentUnits(from.unit, now.unit)) {
    if (stated && applied.converted) return { status: "converted" };
    const why = `The frozen limits are for ${measurementText(from)}, and this run measures ${measurementText(now)}.`;
    return convertiblePair(from.unit, now.unit)
      ? { status: "convert", reason: `${why} Convert the limits, or compute a new baseline.` }
      : { status: "refuse", reason: `${why} These units cannot be converted into each other: compute a new baseline.` };
  }
  if (sameMeasurement(from, now)) return { status: "same" };
  return stated ? { status: "confirmed" }
    : { status: "confirm", reason: `The frozen limits are for ${measurementText(from)}, and this run measures ${measurementText(now)}. Confirm that it is the same measurement, or compute a new baseline.` };
}

/** The set a request sends: the frozen one, in the run's unit, with what it is applied to; or why it cannot be. */
export function appliedSet(set: FrozenLimitSet, applied: SpcApplied | undefined, now: SpcMeasurement): FrozenLimitSet | { error: string } {
  const m = matchFrozen(set, applied, now);
  if ("reason" in m) return { error: m.reason };
  const to = { name: now.name, unit: now.unit, how: m.status };
  if (m.status !== "converted" || !applied?.converted) return { ...set, applied_to: to };
  return { ...set, ...applied.converted, applied_to: { ...to, frozen_center: set.center, frozen_sigma_hat: set.sigma_hat } };
}

/** Which limits a finished chart applied, for its tables, reading and figure: [label, value] lines. */
export function appliedLines(set: FrozenLimitSet): [string, string][] {
  const to = set.applied_to;
  const out: [string, string][] = [["limits frozen for", set.measured ? measurementText(set.measured) : "not recorded when frozen"]];
  if (set.source.grouping) out.push(["baseline subgroups", set.source.grouping]);
  if (set.source.rows) out.push(["baseline rows", set.source.rows]);
  if (!to) return out;
  out.push(["limits applied to", measurementText(to)]);
  if (to.how === "confirmed") out.push(["measurement match", "confirmed by the user"]);
  if (to.how === "converted") {
    out.push(["measurement match", `converted from ${set.measured?.unit ?? "?"} at the user's request (frozen center ${to.frozen_center}, sigma-hat ${to.frozen_sigma_hat})`]);
  }
  return out;
}

/** One line for the chart and its export: whose limits these are. */
export function appliedCaption(set: FrozenLimitSet): string {
  const to = set.applied_to;
  const whose = set.measured ? measurementText(set.measured) : "measurement not recorded";
  const how = to?.how === "converted" ? `, converted to ${to.unit}` : to?.how === "confirmed" ? `, applied to ${measurementText(to)} as confirmed` : "";
  return `Frozen limits r${set.revision}: ${whose}, from ${set.source.dataset_name ?? "?"}${how}`;
}
