// The unit a magnetic SLD is SHOWN in. Pure: no React, no store.
//
// A view setting only: the model, the stored records and the wire keep the magnetic SLD in Å⁻² (what refl1d calls rhoM), and
// the axis, chips, tooltips, tables and exports that show it convert on the way out and say which unit they used.
// The constant is refl1d's own scattering factor for a magnetic induction, B2SLD (refl1d/sample/reflectivity.py): a field B in
// tesla scatters like a nuclear SLD of B2SLD x 10^-6 Å⁻². The magnetisation M gives B = mu0 M, so an M in kA/m is
// B2SLD x mu0 x 10^3 x 10^-6 Å⁻² per kA/m. 1 emu/cm³ is exactly 1 kA/m, so the two units differ in name only.

export type MagUnit = "sld" | "emu" | "kam";

/** refl1d's B2SLD: 10^-6 Å⁻² of SLD per tesla of induction (refl1d/lib/python/magnetic.py, reflectivity.py). Do not "fix". */
export const B2SLD = 2.31604654;
/** The vacuum permeability, T m / A (the 2019 SI value; the old 4 pi 10^-7 differs by 5 parts in 10^10). */
export const MU0 = 1.25663706212e-6;
/** 10^-6 Å⁻² of magnetic SLD per kA/m (equally per emu/cm³) of magnetisation. */
export const SLD_PER_KAM = B2SLD * MU0 * 1e3;

export const MAG_UNITS: readonly MagUnit[] = ["sld", "emu", "kam"];

export const MAG_UNIT_LABEL: Record<MagUnit, string> = {
  sld: "10⁻⁶ Å⁻²",
  emu: "emu/cm³",
  kam: "kA/m",
};

/** Plain words for a menu or a tooltip. */
export const MAG_UNIT_NAME: Record<MagUnit, string> = {
  sld: "10⁻⁶ Å⁻² (scattering length density)",
  emu: "emu/cm³ (magnetisation)",
  kam: "kA/m (magnetisation)",
};

/** Value shown in `unit` per 1 Å⁻² stored. */
export function perAngstromSq(unit: MagUnit): number {
  return unit === "sld" ? 1e6 : 1e6 / SLD_PER_KAM;
}

/** A stored magnetic SLD (Å⁻²) as shown in `unit`. Null and NaN stay as they are. */
export function showMagSld(value: number | null, unit: MagUnit): number | null {
  return value == null || !Number.isFinite(value) ? value : value * perAngstromSq(unit);
}

/** A number typed in `unit` as the stored magnetic SLD (Å⁻²). */
export function storeMagSld(shown: number, unit: MagUnit): number {
  return shown / perAngstromSq(unit);
}

/** The number of decimals worth showing for `unit` (a kA/m value is a few hundred, an SLD a few tenths). */
export function magDecimals(unit: MagUnit): number {
  return unit === "sld" ? 2 : 0;
}

export function isMagUnit(v: unknown): v is MagUnit {
  return v === "sld" || v === "emu" || v === "kam";
}
