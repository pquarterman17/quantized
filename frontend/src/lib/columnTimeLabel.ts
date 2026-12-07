// A group (a level of a column) named the way the column is shown: a date column's levels read as dates, a month column's
// as month names, and so on, in the same order as the numbers (ascending numbers ARE time order). A column that is not a
// date / time / month / weekday column keeps `groupLevelLabel` (lib/categorical.ts). Lazy callers only: the plot's
// eager group split keeps its plain labels, because this pulls the date formatter in.

import { groupLevelLabel } from "./categorical";
import { columnTimeKind } from "./columnKind";
import type { ColumnProps } from "./columnProps";
import { AUTO, DEFAULT_PATTERN, formatTimeCell } from "./columnTime";
import type { DataStruct } from "./types";

export function levelLabelIn(data: DataStruct, channel: number, level: number, columnProps?: Record<number, ColumnProps>): string {
  const ct = data.cat_levels?.[channel] ? null : columnTimeKind({ data, columnProps }, channel);
  return ct ? formatTimeCell(level, ct.pattern === AUTO ? { kind: ct.kind, pattern: DEFAULT_PATTERN[ct.kind] } : ct) : groupLevelLabel(data, channel, level);
}
