// The Variability chart's default picks. A factor must GROUP rows: a categorical channel (a text
// column included, see ../useGroupableActive) with at least two levels and fewer than one level per
// row, since a column with a level per row (an id) makes every cell a single observation and the
// nested model "B(A) not estimable". `factorDefaults` prefers such columns and says when it could
// not find two, so the panel shows a "pick a factor" state instead of running a design that cannot
// work (acceptance pass 16, U-d).

import { channelModelingType, isCategorical } from "../../../lib/modeling";
import type { Dataset } from "../../../lib/types";

/** Distinct levels the channel takes (its category list, else its distinct finite values). */
function levelCount(ds: Dataset, channel: number): number {
  const levels = ds.data.cat_levels?.[channel];
  if (levels) return levels.length;
  return new Set(ds.data.values.map((row) => row[channel]).filter(Number.isFinite)).size;
}

/** Channels that can be a factor, in sheet order. */
export function factorCandidates(ds: Dataset | null): number[] {
  if (!ds) return [];
  const rows = ds.data.values.length;
  return ds.data.labels.flatMap((_, i) => {
    if (!isCategorical(channelModelingType(ds, i))) return [];
    const levels = levelCount(ds, i);
    return levels >= 2 && levels * 2 <= rows ? [i] : [];
  });
}

export interface FactorDefaults {
  a: number;
  b: number;
  response: number;
  /** False when fewer than two factor candidates exist: the picks are placeholders the panel must not run. */
  ok: boolean;
}

/** First continuous channel not in `avoid`, else the first channel not in `avoid`. */
function responseFor(ds: Dataset | null, avoid: number[]): number {
  if (!ds) return 0;
  const n = ds.data.labels.length;
  for (let i = 0; i < n; i++) if (!avoid.includes(i) && !isCategorical(channelModelingType(ds, i))) return i;
  for (let i = 0; i < n; i++) if (!avoid.includes(i)) return i;
  return 0;
}

export function factorDefaults(ds: Dataset | null): FactorDefaults {
  const [first, second] = factorCandidates(ds);
  const ok = first !== undefined && second !== undefined;
  const a = first ?? 0;
  // Placeholders when not ok: any other channel, so the three picks stay distinct.
  const b = second ?? (ds && ds.data.labels.length > 1 ? (a === 0 ? 1 : 0) : a);
  return { a, b, response: responseFor(ds, [first ?? -99, second ?? b]), ok };
}
