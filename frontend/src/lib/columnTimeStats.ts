// The worksheet's statistics footer for a date, time, month or weekday column. The statistics themselves are the
// route's, computed on the stored numbers; only their reading changes here: the places on the scale (mean, min, max,
// median) are drawn in the column's pattern, the spreads (SD, SEM, range) are lengths (days for a date, seconds for
// a time of day), and what has no meaning for such a column (a sum, a variance, a mean month) is an em-dash, never a
// number that looks like one.

import { type ColumnTime, DEFAULT_PATTERN, AUTO, formatTimeCell } from "./columnTime";

const PLACES = new Set(["mean", "min", "max", "median"]);
const SPREADS = new Set(["std", "sem", "range"]);

/** One footer cell of a column that holds `ct`. `plain` formats a plain number by its statistic key (the footer's own). */
export function formatTimeStat(key: string, v: unknown, ct: ColumnTime, plain: (key: string, v: unknown) => string): string {
  if (key === "N" || key === "missing") return plain(key, v);
  if (typeof v !== "number" || !Number.isFinite(v)) return "—";
  if (PLACES.has(key)) {
    if ((ct.kind === "month" || ct.kind === "weekday") && key === "mean") return "—";
    return formatTimeCell(v, ct.pattern === AUTO ? { kind: ct.kind, pattern: DEFAULT_PATTERN[ct.kind] } : ct);
  }
  if (SPREADS.has(key)) {
    if (ct.kind === "date") return `${plain(key, v / 86400)} d`;
    if (ct.kind === "time") return `${plain(key, v)} s`;
  }
  return "—";
}
