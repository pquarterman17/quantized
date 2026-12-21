// Reading a stored colour ramp (a `.dwk`, a template). Split out of `seriesRamp.ts`: only lazy readers call it.

import { RAMP_MAPS, type RampMap, type SeriesRamp } from "./seriesRamp";

/** A valid ramp from untrusted input (a `.dwk`, a template), else null. The lists are kept as arrays; their entries and their length (24) are
 *  checked where they are applied (`seriesRampImpl.cleanLists`), which this eager reader must not import. */
export function sanitizeSeriesRamp(v: unknown): SeriesRamp | null {
  if (typeof v !== "object" || v === null) return null;
  const o = v as Record<string, unknown>;
  const r: Record<string, unknown> = {};
  if (RAMP_MAPS.includes(o.map as RampMap)) {
    r.map = o.map;
    if (o.reverse === true) r.reverse = true;
    if (o.order === "value") r.order = "value";
  }
  for (const k of ["colors", "dashes", "symbols"]) if (Array.isArray(o[k])) r[k] = o[k]; // a gradient ignores `colors` where they are applied
  const n = o.vary as number;
  if (typeof n === "boolean" || (Number.isInteger(n) && n >= 2)) r.vary = n;
  return Object.keys(r).length ? (r as SeriesRamp) : null;
}

export type { SeriesRamp };
