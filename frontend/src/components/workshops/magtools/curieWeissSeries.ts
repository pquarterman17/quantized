// Curie-Weiss: the pure row and range helpers of the fit hook.

import type { ErrorBinding } from "../../../lib/errorRoles";
import type { Dataset } from "../../../lib/types";

export function finiteRange(values: readonly number[]): [number, number] {
  let lo = Number.POSITIVE_INFINITY;
  let hi = Number.NEGATIVE_INFINITY;
  const top = [Number.NEGATIVE_INFINITY, Number.NEGATIVE_INFINITY, Number.NEGATIVE_INFINITY];
  for (const value of values) {
    if (!Number.isFinite(value)) continue;
    lo = Math.min(lo, value);
    hi = Math.max(hi, value);
    if (value >= top[2]) [top[0], top[1], top[2]] = [top[1], top[2], value];
    else if (value >= top[1]) [top[0], top[1]] = [top[1], value];
    else if (value > top[0]) top[0] = value;
  }
  if (!Number.isFinite(lo)) return [0, 0];
  // Curie--Weiss behaviour is normally assessed in the high-temperature
  // paramagnetic regime. Start with the upper 40% of the measured span, while
  // keeping both endpoints explicit and editable rather than silently using
  // the legacy backend's auto-range fallback.
  const highTemperatureStart = lo + 0.6 * (hi - lo);
  // A tiny worksheet still starts with the minimum three candidate rows
  // visible to the backend, rather than immediately failing its n>=3 guard.
  return [Math.min(highTemperatureStart, top[0]), hi];
}

export function swappedSide(side: ErrorBinding["side"]): ErrorBinding["side"] {
  // d(1/chi)/dchi is negative: upper chi uncertainty is lower inverse-chi.
  return side === "+" ? "-" : side === "-" ? "+" : "both";
}

export function scatter(values: readonly (number | null)[], keep: readonly number[], n: number): number[] {
  if (values.length !== keep.length) {
    throw new Error(`backend returned ${values.length} rows for ${keep.length} sent — cannot align the fit`);
  }
  const out = new Array<number>(n).fill(Number.NaN);
  for (let index = 0; index < keep.length; index++) out[keep[index]] = values[index] ?? Number.NaN;
  return out;
}

export function yErrorRoles(dataset: Dataset, yKey: number): ErrorBinding[] {
  return (dataset.errorRoles ?? []).filter((role) =>
    role.axis === "y" && role.target === yKey && role.channel >= 0 &&
    role.channel < dataset.data.labels.length,
  );
}
