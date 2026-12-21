// Reading a persisted axis limit. Split out of `axisLim.ts`: only lazy readers call it.

import type { HalfLim } from "./axisLim";

/** Restore a persisted limit: a fixed pair, a half-open pair (one finite
 *  side, the other `null`), or `null`. Anything else is dropped to auto. */
export function sanitizeHalfLim(v: unknown): HalfLim | null {
  const ok = (x: unknown) => x === null || (typeof x === "number" && Number.isFinite(x));
  return Array.isArray(v) && v.length === 2 && ok(v[0]) && ok(v[1]) && (v[0] !== null || v[1] !== null)
    ? [v[0] as number | null, v[1] as number | null]
    : null;
}

export type { HalfLim };
