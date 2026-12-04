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
