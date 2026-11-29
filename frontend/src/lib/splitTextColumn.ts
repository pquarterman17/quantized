// A recorded Split step names a CSV text column by NAME, not by number: a text column's number is its position
// after the real channels (`lib/groupableColumns`), which differs on a sheet with another column order. Replay
// reads the name on the sheet it runs on; a name the sheet does not have refuses (never another column).

import { withTextGroupData } from "./groupableColumns";
import type { DataStruct } from "./types";

/** The name to record for split column `col` of `data`: its label when it is a text column, else undefined. */
export function splitColumnName(data: DataStruct, col: number): string | undefined {
  return col >= data.labels.length ? withTextGroupData(data).labels[col] : undefined;
}

/** The column to split `data` by: `col` itself for a step with no `colName` (a real column, or a step recorded
 *  before names), else the text column of that name on THIS sheet (null when it has none). */
export function resolveSplitColumn(data: DataStruct, col: number, colName?: string): number | null {
  if (colName === undefined) return col;
  const at = withTextGroupData(data).labels.lastIndexOf(colName);
  return at >= data.labels.length ? at : null;
}
