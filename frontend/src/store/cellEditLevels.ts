// The categorical-level guards of the cell-edit slice (store/cellEditRun.ts), moved out of it under its size pin.
// The ruling they implement is written at the top of that module (P1.6b item 7).

import { categoricalLevels, isCategoricalChannel } from "../lib/categorical";
import type { Dataset } from "../lib/types";

/** Is `value` a code the categorical level table at `col` already has an
 *  entry for? NaN (missing) is handled by the CALLER, not here — this only
 *  judges a real, finite candidate code. */
export function isValidExistingCode(ds: Dataset, col: number, value: number): boolean {
  if (col < 0 || !isCategoricalChannel(ds.data, col)) return true; // guard doesn't apply
  const levels = categoricalLevels(ds.data, col)!;
  return Number.isInteger(value) && value >= 0 && value < levels.length;
}

/** `cat_levels` with a paste's new labels appended (lib/clipboardGrid's
 *  `newLevels`, whose codes already point past the current table), or null
 *  when the paste adds none. Mirrors setCategoricalCell's "extend" branch. */
export function withNewLevels(ds: Dataset, added?: Readonly<Record<number, readonly string[]>>) {
  let out: Record<number, string[]> | null = null;
  for (const [key, labels] of Object.entries(added ?? {})) {
    const levels = categoricalLevels(ds.data, Number(key));
    if (levels && labels.length) out = { ...(out ?? ds.data.cat_levels), [key]: [...levels, ...labels] };
  }
  return out;
}
