import { categoryLevels, isCategoricalChannel } from "./categorical";
import type { DataStruct, DefaultTrace } from "./types";

/** Owner decision 2026-12-17: a text column of REPEATED group names used as X
 *  (several rows per group: ctrl, ctrl, ctrl, drug, ...) is drawn as symbols only.
 *  A connecting line would zig-zag between the rows of one group and between
 *  groups, which means nothing on a category axis. Only the line-type defaults
 *  change ("Line", "Line + markers"); Scatter / Step / Area stay as chosen, and a
 *  series that has its own style (`SeriesStyle.explicit`, or a set `line`) keeps it
 *  because the trace only fills UNSET style fields. */
export function categoryXTrace<T extends DefaultTrace | undefined>(trace: T, data: DataStruct | null | undefined, xKey: number | null | undefined): T | "Scatter" {
  if (trace !== "Line" && trace !== "Line + markers") return trace;
  if (!data || xKey == null || !isCategoricalChannel(data, xKey)) return trace;
  return data.time.length > categoryLevels(data, xKey).length ? "Scatter" : trace;
}
