// Which worksheet columns hold dates, times of day, months or weekdays (lib/columnKind.ts), as one stable function
// the grid, the cell editor and the copy/export code share, so none of them can disagree about a column.

import { useMemo } from "react";

import type { ColumnProps } from "../../../lib/columnProps";
import { columnTimeKind } from "../../../lib/columnKind";
import { AUTO, type ColumnTime } from "../../../lib/columnTime";
import type { DataStruct } from "../../../lib/types";

export type KindOf = (col: number) => ColumnTime | null;

export function useColumnKinds(data: Pick<DataStruct, "metadata" | "labels">, columnProps: Record<number, ColumnProps> | undefined): KindOf {
  return useMemo(() => (col: number) => columnTimeKind({ data, columnProps }, col), [data.metadata, data.labels, columnProps]); // eslint-disable-line react-hooks/exhaustive-deps -- `data` is read for those two fields only
}

/** A pixel width a date or time column needs to show its pattern in full, or null for the default width. */
export function timeColumnWidth(ct: ColumnTime | null): number | null {
  if (!ct || ct.kind !== "date") return null;
  if (ct.pattern === AUTO || ct.pattern === "YYYY-MM-DD HH:MM:SS") return 168;
  return ct.pattern === "YYYY-MM-DD HH:MM" ? 144 : null;
}
