// The one place a moment / magnetization unit SPELLING becomes a unit (the TypeScript half of
// `quantized/calc/magnetometry_unit_names.py`; both answer the list in
// `__fixtures__/normalizationUnits.json`, so the two cannot drift). "emu/cm3", "emu/cc", "emu cm-3" and
// "emu/cm³" are one unit; "A m^2", "Am2", "A*m^2" and "A·m²" are one; "memu", "µemu" and "uemu" are raw
// moments with their own factor. Case carries meaning where an SI prefix is involved: `mA·m²` is 1e-3 A·m²,
// `MA·m²` is 1e6 A·m², and a lower-case `ma` is no unit at all. A spelling nobody knows comes back as
// typed, and `isKnownMagUnit` says so: callers refuse it with its own message.

export type MomentBasis = "none" | "mass" | "volume" | "area";

const MICRO = "µ"; // U+00B5
const EXP: Readonly<Record<string, number>> = { "": 0, n: -9, u: -6, m: -3, k: 3, M: 6 };
const pretty = (prefix: string): string => (prefix === "u" ? MICRO : prefix);
const pow10 = (e: number): number => Number(`1e${e}`);

/** Typography that does not change a unit is dropped; "/" and every "-" stay ("emu cm-3" is not "emu/cm-3"). */
function squash(unit: string): string {
  return unit.trim().replace(/[µμ]/g, "u").replace(/²/g, "2").replace(/³/g, "3").replace(/⁻/g, "-").replace(/¹/g, "1")
    .replace(/[\s^{}*·•×._]/g, "");
}

const perEmu = new Map<string, [MomentBasis, number]>();
const spellings = new Map<string, string>();
const rawToEmu: Record<string, number> = {};

function add(canonical: string, basis: MomentBasis, per: number, ...aliases: string[]): void {
  perEmu.set(canonical, [basis, per]);
  for (const s of [canonical, ...aliases]) spellings.set(squash(s), canonical);
}

// 1 emu = 1e-3 A·m² exactly = 1 mA·m². A prefix 10^e makes the unit 10^e times larger.
for (const [p, e] of Object.entries(EXP)) {
  const emu = `${pretty(p)}emu`;
  add(emu, "none", pow10(-e), ...(p === "" ? [emu.replace("emu", "EMU"), emu.replace("emu", "Emu")] : []));
  rawToEmu[emu] = pow10(e);
  const am2 = `${pretty(p)}A·m²`;
  add(am2, "none", pow10(-3 - e), `${p}Am2`, `${p}A m^2`, `${p}A*m^2`, `${p}A.m2`, `${p}A m2`, `${p}Am²`, ...(p === "" ? ["J/T", "JT-1"] : []));
  rawToEmu[am2] = pow10(e + 3);
}
add("emu/g", "mass", 1, "emug-1", "emu g-1", "emu/gram", "EMU/g");
add("A·m²/kg", "mass", 1, "Am2/kg", "Am2kg-1", "A m^2/kg", "A m^2 kg^-1", "J/T/kg", "JT-1kg-1");
add("emu/cm³", "volume", 1, "emu/cm3", "emu/cm^3", "emu/cc", "emu cm-3", "emu cm^-3", "emu/cm**3", "EMU/cc", "EMU/cm3");
for (const p of ["", "m", "k", "M"]) add(`${p}A/m`, "volume", pow10(3 - EXP[p]!), `${p}Am-1`, `${p}A m^-1`, `${p}A m-1`);
add("emu/cm²", "area", 1, "emu/cm2", "emu/cm^2", "emu cm-2", "emu cm^-2");
add("A·m²/m²", "area", 10, "Am2/m2", "A m^2/m^2");

/** emu per one of each RAW moment unit (the source of a normalization). */
export const RAW_MOMENT_TO_EMU: Readonly<Record<string, number>> = rawToEmu;
/** The value of one emu per one canonical divisor unit, for every known unit. */
export const OUTPUT_PER_EMU: Readonly<Record<string, number>> = Object.fromEntries([...perEmu].map(([u, [, v]]) => [u, v]));

/** The canonical spelling of a known unit, else the text as typed (trimmed). */
export function canonicalMagUnit(unit: string): string {
  return spellings.get(squash(unit)) ?? unit.trim();
}
export const isKnownMagUnit = (unit: string): boolean => perEmu.has(canonicalMagUnit(unit));
/** Total moment / per mass / per volume / per area, or null for a unit nobody knows. */
export const magUnitBasis = (unit: string): MomentBasis | null => perEmu.get(canonicalMagUnit(unit))?.[0] ?? null;
export const isRawMagMoment = (unit: string): boolean => canonicalMagUnit(unit) in rawToEmu;
/** A/m per one of a volume-normalized unit, or null (one emu/cm³ is 1e3 A/m). */
export function magnetizationToAm(unit: string): number | null {
  const u = canonicalMagUnit(unit);
  return magUnitBasis(u) === "volume" ? 1e3 / perEmu.get(u)![1] : null;
}
/** The units a user may DECLARE for a column that has none: the raw moments people actually use, then the normalized ones. */
export const DECLARABLE_MOMENT_UNITS: readonly string[] = ["emu", "A·m²", "memu", `${MICRO}emu`, "mA·m²", "emu/g", "A·m²/kg", "emu/cm³", "A/m", "kA/m", "emu/cm²", "A·m²/m²"];

// --- applied-field units (mirror of `canonical_field_unit` / FIELD_TO_OE in calc/magnetometry_units.py) ---
/** Oe per one of each field unit: 1 G = 1 Oe (CGS), 1 T = 1e4 G, 1 A/m = 4 pi / 1e3 Oe. */
export const FIELD_TO_OE: Readonly<Record<string, number>> = {
  Oe: 1, kOe: 1e3, G: 1, kG: 1e3, "µT": 1e-2, mT: 10, T: 1e4, "A/m": (4 * Math.PI) / 1e3, "kA/m": 4 * Math.PI,
};
// Case carries meaning ("kG" kilogauss, "kg" a kilogram, "g" a gram), so only these spellings are known.
const FIELD_SPELLINGS: Readonly<Record<string, string>> = {
  Oe: "Oe", oe: "Oe", OE: "Oe", kOe: "kOe", koe: "kOe", KOe: "kOe", G: "G", gauss: "G", Gauss: "G",
  kG: "kG", kgauss: "kG", kGauss: "kG", T: "T", tesla: "T", Tesla: "T", mT: "mT", uT: "µT", "µT": "µT", "μT": "µT",
  "A/m": "A/m", "Am-1": "A/m", "A m-1": "A/m", "A m^-1": "A/m", "A/M": "A/m",
  "kA/m": "kA/m", "kAm-1": "kA/m", "kA m-1": "kA/m", "kA m^-1": "kA/m",
};
/** The canonical spelling of a known field unit, else the text as typed (trimmed). */
export const canonicalFieldUnit = (unit: string): string => FIELD_SPELLINGS[unit.trim()] ?? unit.trim();
export const isKnownFieldUnit = (unit: string): boolean => canonicalFieldUnit(unit) in FIELD_TO_OE;
