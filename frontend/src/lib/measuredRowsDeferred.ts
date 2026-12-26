// The half of `./measuredRows` that only lazy chunks call, moved verbatim so it ships with them and not in
// the startup chunk. `./measuredRows` re-exports it, so importers name that module.

import type { DataStruct } from "./types";
import { measuredRows } from "./measuredRows";

/** `rows` of the sheet kept for channel `channel`: only its measured ones when it has its own depths, so a
 *  series built from them leaves every filled row `undefined` and its line joins across. */
export function measuredOnly(data: DataStruct | null | undefined, channel: number, rows: readonly number[]): readonly number[] {
  const mask = measuredRows(data)?.get(channel);
  return mask ? rows.filter((r) => mask[r]) : rows;
}
