// What a figure request says about its X column's kind: the worksheet's column format (a date, a time of day) lives in
// `Dataset.columnProps`, which the server never sees, so the spec carries the kind and pattern of the plotted X column
// (`routes/export_figures_xtime.py`). Without a live dataset (a frozen export) nothing is carried and the server reads the
// importers' flags, as the screen does.

import { columnTimeKind } from "./columnKind";
import { AUTO, flagKind } from "./columnTimeKinds";
import type { Dataset } from "./types";

export interface XTimeWire {
  kind: "date" | "time";
  /** The column's display pattern, or "" for the importers' default look. */
  pattern: string;
}

export function xTimeSpec(ds: Dataset | null | undefined, xKey: number | null | undefined): { x_time?: XTimeWire } {
  const col = xKey ?? -1;
  // An importer-flagged column is read by the server from the same flag: the request stays as it was, unless the user gave it a pattern.
  const flagged = !!ds && flagKind(ds.data.metadata, ds.data.labels, col) !== null;
  const ct = ds ? columnTimeKind(ds, col) : null;
  return ct && (ct.kind === "date" || ct.kind === "time") && (!flagged || ct.pattern !== AUTO) ? { x_time: { kind: ct.kind, pattern: ct.pattern === AUTO ? "" : ct.pattern } } : {};
}

/** What the curves `cols` on one Y axis are, as the request carries it: all one date or time kind. A pattern all of them share, or the
 *  importers' flags alone (then the server reads the flags), as for X. */
export function axisTimeSpec(ds: Dataset | null | undefined, cols: readonly number[]): XTimeWire | undefined {
  const cts = ds ? cols.map((c) => columnTimeKind(ds, c)) : [];
  const one = cts[0];
  if (!ds || !one || (one.kind !== "date" && one.kind !== "time") || cts.some((c) => c?.kind !== one.kind)) return undefined;
  const pattern = cts.every((c) => c?.pattern === one.pattern) ? one.pattern : AUTO;
  return pattern === AUTO && cols.every((c) => flagKind(ds.data.metadata, ds.data.labels, c) !== null) ? undefined : { kind: one.kind, pattern: pattern === AUTO ? "" : pattern };
}

/** The same for the left Y axis (`y_time`: the curves of `plotted` on none of the others) and Y2 (`y2_time`: the `y2` ones); `taken`
 *  holds the channels a Y3+ axis has (`y_axes[i].time`, lib/multiYWire.ts). */
export function yTimeSpec(ds: Dataset | null | undefined, plotted: readonly number[], y2: readonly number[] | null | undefined, taken?: ReadonlySet<number>): { y_time?: XTimeWire; y2_time?: XTimeWire } {
  const left = axisTimeSpec(ds, plotted.filter((c) => !y2?.includes(c) && !taken?.has(c)));
  const right = axisTimeSpec(ds, plotted.filter((c) => y2?.includes(c) && !taken?.has(c)));
  return { ...(left ? { y_time: left } : {}), ...(right ? { y2_time: right } : {}) };
}
