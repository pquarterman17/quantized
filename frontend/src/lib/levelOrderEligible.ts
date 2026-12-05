// Which columns can have their level order set (W17). A categorical column always can; so can a number column that holds a few
// distinct values (a dose, a batch number, a year), because `categoryLevels` (lib/categorical.ts) already reads `level_order` for
// any channel and lists such a column's levels as its distinct values. More than ORDERABLE_MAX values is a measurement, not a
// category: the panel would be a list nobody orders.

import { columnOf, isCategoricalChannel, levelCountOf } from "./categorical";
import type { DataStruct } from "./types";

export const ORDERABLE_MAX = 30;

/** True for a category column, or a value column with 2 to ORDERABLE_MAX distinct finite values. */
export function canOrderLevels(data: DataStruct, channel: number): boolean {
  if (channel < 0 || channel >= data.labels.length) return false;
  if (isCategoricalChannel(data, channel)) return true;
  const n = levelCountOf(columnOf(data, channel));
  return n >= 2 && n <= ORDERABLE_MAX;
}

/** Why `channel` cannot be ordered, for a message; null when it can. */
export function orderRefusal(data: DataStruct, channel: number): string | null {
  if (canOrderLevels(data, channel)) return null;
  const n = levelCountOf(columnOf(data, channel));
  return n > ORDERABLE_MAX ? `it holds ${n} distinct values (more than ${ORDERABLE_MAX})` : "it has fewer than two distinct values";
}
