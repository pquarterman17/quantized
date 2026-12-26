// The half of `./columnmeta` that only lazy chunks call, moved verbatim so it ships with them and not in
// the startup chunk. `./columnmeta` re-exports it, so importers name that module.

import type { DataStruct } from "./types";
import { columnMetaList, type ColumnMeta } from "./columnmeta";

/** Metadata for one value-channel index, or undefined when there's none
 *  (non-Origin dataset, a negative index, or `col` past the decoded Origin
 *  columns — e.g. a worksheet computed column). */
export function columnMetaAt(ds: Pick<DataStruct, "metadata">, col: number): ColumnMeta | undefined {
  if (col < 0) return undefined;
  return columnMetaList(ds)[col];
}
