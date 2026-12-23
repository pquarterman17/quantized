// Reflectometry workspace: the limits a fitted value has when nobody typed any, in the ONE place that makes them. The fit request
// (`reflWsCompile`), the boxes' grey placeholders and the slider's ends all read them from here, so what the screen shows is what the
// fit uses. They are worked out from the value as it stands when the request is built, so they move with it.
//
//   thickness   0.5 to 1.5 times the value (0 to 100 Å for a value of 0 or less)
//   roughness   0 to 3 times the larger of the value and 5 Å
//   SLD, mSLD   the value plus and minus half its size (plus and minus 1e-6 Å⁻² for 0)
//   iSLD        the same, but never below 0
//   angle       0 to 180 degrees, widened to hold the value
//   dead layer  0 to the larger of 100 Å and twice the value
//
// A limit the user types replaces the default on its side only. Pure.

import { defaultBounds, type GlobalField } from "../reflectivity/reflFitModel";
import type { LayerField, WsParam } from "./reflWsTypes";

/** [lower, upper] when no limit is typed. */
export function defaultLimits(field: LayerField | GlobalField, value: number): [number, number] {
  if (field === "dead_above" || field === "dead_below") return [0, Math.max(100, 2 * value)];
  return defaultBounds(field, value);
}

export interface Limits {
  lo: number;
  hi: number;
  /** The lower / upper limit was typed (not the default). */
  typedLo: boolean;
  typedHi: boolean;
}

/** The limits a fit of `p` would use: the typed ones, else the defaults around its value. */
export function effectiveLimits(field: LayerField | GlobalField, p: WsParam): Limits {
  const [dlo, dhi] = defaultLimits(field, p.value);
  return { lo: p.min ?? dlo, hi: p.max ?? dhi, typedLo: p.min !== null, typedHi: p.max !== null };
}

/** What the engine does with a value that is outside its limits: it refuses to fit it, and does not look at a fixed one. */
export const OUTSIDE_RULE = "The fit will not start while this value is outside its limits.";

/** A lower and upper limit as a pair, or the one sentence that says why not. */
export function checkLimits(lo: number, hi: number): string | null {
  return lo < hi ? null : "The lower limit must be below the upper limit.";
}

/** Is the value outside the limits it would be fitted between? */
export const outside = (l: Limits, value: number): boolean => value < l.lo || value > l.hi;

/** The limit a "Widen" types, for a fit that stopped at `side` of the limits `range` it ran between: that end moved out by the whole
 *  range, from the value (never below 0 where the value cannot be negative). The defaults have moved on with the value since the fit,
 *  so the widening starts from what the fit used. */
export function widenedLimit(field: LayerField | GlobalField, range: readonly [number, number], side: "lo" | "hi", value: number): number {
  const span = range[1] - range[0];
  const v = side === "lo" ? value - span : value + span;
  const nonNegative = field === "thickness" || field === "roughness" || field === "isld" || field === "dead_above" || field === "dead_below";
  return side === "lo" && nonNegative ? Math.max(0, v) : v;
}
