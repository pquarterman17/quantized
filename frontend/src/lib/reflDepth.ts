// The depth convention of every SLD profile in the app, in one place. Pure: no React, no store.
//
// DISTANCE FROM THE SUBSTRATE: the substrate surface is 0, the substrate lies at negative distance (the LEFT of a plot)
// and the distance grows towards the ambient. The server draws every profile this way (calc/sld_substrate.py), so a live
// answer needs no conversion. Only a STORED record written before the convention holds its profile the other way
// (depth from the top of the stack, the ambient on the left); its numbers are never rewritten: `displayCurves` reads it
// in the new direction, once, on the way in. A record that was written with the convention says so (`frame`), and a
// profile that is already in the new frame is returned as it is, so reading a record twice can never mirror it twice.

/** The axis title, with its unit, that every depth axis, worksheet column and report figure carries. */
export const DEPTH_LABEL = "Distance from substrate (Å)";
/** The same title for a column or axis that names its unit apart. */
export const DEPTH_NAME = "Distance from substrate";

/** What a profile's `z` is measured from: `substrate` is the convention; absent on a record that predates it. */
export type DepthFrame = "substrate";

/** Where the server's default grid puts its end beyond the film when no interface reaches further (calc.sld.plateau_range). */
const PLATEAU_PADDING = 50;

const finite = (v: number | null | undefined): v is number => v != null && Number.isFinite(v);

/** The position of the substrate surface in a profile that runs from the TOP of the stack (an older record), from the
 *  profile alone: the half-way point of the last step. The last transition is the one into the substrate's own SLD (the
 *  value at the far end); its height is read from the first plateau or peak beyond it. A grid that ends the default
 *  50 Å beyond the surface (a sharp interface) is recognised and gives the exact position. A film with the
 *  substrate's own SLD is invisible to this: the last step is then the ambient's (an old record of that kind is placed by it). */
export function estimateSubstrateZ(z: readonly number[], sld: readonly (number | null)[]): number {
  const n = Math.min(z.length, sld.length);
  if (n === 0) return 0;
  const end = z[n - 1];
  const rest = end - PLATEAU_PADDING;
  const level = sld[n - 1];
  if (!finite(level)) return rest;
  const dev = (i: number): number => (finite(sld[i]) ? (sld[i] as number) - level : 0);
  let range = 0;
  for (let i = 0; i < n; i++) range = Math.max(range, Math.abs(dev(i)));
  if (range < 1e-12) return rest;
  // The last step as seen from the substrate end: first point that has left the level, then up to its plateau or peak.
  let j = n - 1;
  while (j > 0 && Math.abs(dev(j)) < 1e-3 * range) j--;
  let k = j;
  while (k > 0 && Math.abs(dev(k - 1)) >= Math.abs(dev(k)) - 1e-9 * range) k--;
  const half = dev(k) / 2;
  let i = j;
  while (i > k && Math.abs(dev(i)) < Math.abs(half)) i--;
  const lo = Math.abs(dev(i));
  const hi = Math.abs(dev(Math.min(i + 1, n - 1)));
  const f = hi > lo ? (Math.abs(half) - lo) / (hi - lo) : 0;
  const at = z[i] + f * (z[Math.min(i + 1, n - 1)] - z[i]);
  // A sharp last interface ends its grid exactly the default padding beyond it: that is the better number.
  return Math.abs(at - rest) <= 2 ? rest : at;
}

/** `v` in reverse order: the far end of the old axis is the substrate side of the new one. */
function reversed<T>(v: readonly T[]): T[] {
  return [...v].reverse();
}

/** One stored profile's depth axis turned into the convention: `d = total - z`, ascending, every column in step. */
export function mirrorProfile<P extends { z: number[] }>(profile: P, total: number, columns: readonly (keyof P)[]): P {
  const out: P = { ...profile, z: reversed(profile.z).map((v) => total - v) };
  for (const c of columns) (out as Record<keyof P, unknown>)[c] = reversed(profile[c] as unknown as unknown[]);
  return out;
}

/** The part of a stored fit's curves this module reads and writes. Structural, so the stored type need not be imported. */
export interface DepthCurves {
  frame?: DepthFrame;
  sld: { z: number[]; sld: (number | null)[] }[];
  magnetic?: { z: number[]; nuclear: (number | null)[]; magnetic: (number | null)[]; angle: (number | null)[] }[];
}

/** A stored fit's curves in the convention. Curves that already say `frame: "substrate"` come back as the SAME object;
 *  older curves come back as a copy with their profiles mirrored (the stored record is untouched) and the frame set.
 *  The one call every reader of stored curves makes, so nothing is converted twice. */
export function displayCurves<C extends DepthCurves>(curves: C): C {
  if (curves.frame === "substrate") return curves;
  return {
    ...curves,
    frame: "substrate" as const,
    sld: curves.sld.map((p) => mirrorProfile(p, estimateSubstrateZ(p.z, p.sld), ["sld"])),
    ...(curves.magnetic ? { magnetic: curves.magnetic.map((m) => mirrorProfile(m, estimateSubstrateZ(m.z, m.nuclear), ["nuclear", "magnetic", "angle"])) } : {}),
  };
}
