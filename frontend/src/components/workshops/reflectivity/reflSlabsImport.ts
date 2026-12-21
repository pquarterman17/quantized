// Reflectivity fit — read a refl1d `*-slabs.dat` into a layer table. Pure: no React, no store.
//
// The file is refl1d's saved profile as a slab table, listed from the SUBSTRATE up to the
// ambient, one row per slab. Its header names every column with its unit, for example
//   # thickness (A)  interface (A)  rho (1e-6/A^2)  irho (1e-6/A^2)  rhoM (1e-6/A^2)  theta (degrees)
// `interface` is the roughness between a slab and the one above it (towards the ambient), which
// is the app's roughness of the same layer. Everything is mapped by column NAME and UNIT; a
// column or unit this reader does not know is refused, never guessed. The app models a moment
// along the field (it enters as +/- msld for the two spin states), so an angle other than 270
// degrees, refl1d's "along the field" for the ++/-- channels, is refused too.

import type { ModelLayer } from "./useReflectivity";

export type SlabsResult = { layers: ModelLayer[]; note: string } | { error: string };

const UNITS: Record<string, { unit: string; scale: number }> = {
  thickness: { unit: "A", scale: 1 },
  interface: { unit: "A", scale: 1 },
  rho: { unit: "1e-6/A^2", scale: 1e-6 },
  irho: { unit: "1e-6/A^2", scale: 1e-6 },
  rhoM: { unit: "1e-6/A^2", scale: 1e-6 },
  theta: { unit: "degrees", scale: 1 },
};
const REQUIRED = ["thickness", "interface", "rho"];
const ALONG_FIELD_DEG = 270;

export function parseSlabs(text: string): SlabsResult {
  const lines = text.split(/\r?\n/).map((l) => l.trim()).filter((l) => l !== "");
  const header = lines.find((l) => l.startsWith("#") && /thickness/.test(l));
  if (!header) return { error: "this is not a refl1d slabs file: no header line naming a thickness column" };
  const cols = [...header.matchAll(/([A-Za-z]+)\s*\(([^)]*)\)/g)].map((m) => ({ name: m[1], unit: m[2].trim() }));
  for (const c of cols) {
    const known = UNITS[c.name];
    if (!known) return { error: `column "${c.name}" is not one this loader knows (thickness, interface, rho, irho, rhoM, theta): nothing was loaded` };
    if (c.unit !== known.unit) return { error: `column "${c.name}" is in ${c.unit}, but this loader reads ${known.unit}: nothing was loaded` };
  }
  const missing = REQUIRED.filter((r) => !cols.some((c) => c.name === r));
  if (missing.length) return { error: `the file has no ${missing.join(", ")} column: nothing was loaded` };
  const at = (name: string) => cols.findIndex((c) => c.name === name);
  const rows = lines.filter((l) => !l.startsWith("#")).map((l) => l.split(/\s+/).map(Number));
  if (rows.length < 2) return { error: "the file needs at least two rows (substrate and ambient)" };
  const bad = rows.findIndex((r) => r.length !== cols.length || r.some((v) => !Number.isFinite(v)));
  if (bad >= 0) return { error: `row ${bad + 1} does not have ${cols.length} finite numbers: nothing was loaded` };
  // 6 significant digits (refl1d writes 15): a longer value is clipped in the parameter table's fields.
  const value = (r: number[], name: string): number => (at(name) < 0 ? 0 : Number((r[at(name)] * UNITS[name].scale).toPrecision(6)));
  const theta = at("theta");
  if (theta >= 0 && at("rhoM") >= 0) {
    const off = rows.find((r) => value(r, "rhoM") !== 0 && Math.abs(((r[theta] % 360) + 360) % 360 - ALONG_FIELD_DEG) > 1e-6);
    if (off) return { error: `a slab with a magnetic SLD has an angle of ${off[theta]} degrees: only ${ALONG_FIELD_DEG} degrees (along the field) is supported, so nothing was loaded` };
  }
  const air = rows[rows.length - 1];
  if (value(air, "rhoM") !== 0) return { error: "the ambient (last row) is magnetic: nothing was loaded" };
  const layers = [...rows].reverse().map((r, i, all): ModelLayer => {
    const end = i === 0 || i === all.length - 1;
    return {
      preset: "",
      sld: value(r, "rho"),
      isld: value(r, "irho"),
      msld: value(r, "rhoM"),
      thickness: end ? 0 : value(r, "thickness"),
      roughness: i === 0 ? 0 : value(r, "interface"),
    };
  });
  const magnetic = layers.some((l) => (l.msld ?? 0) !== 0);
  return {
    layers,
    note: `${layers.length} layers loaded, listed from the ambient down (values to 6 significant digits; thickness and roughness in Å, SLD in Å⁻², converted from 1e-6 Å⁻²${magnetic ? "; the magnetic SLD is for a moment along the field" : ""}).`,
  };
}
