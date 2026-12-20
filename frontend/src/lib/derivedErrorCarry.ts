// Carrying a source's bound error columns into a derived dataset (magnetometry tools, hysteresis background).
//
// The Units and Background tools write a NEW one-column worksheet for the
// plotted moment. Before this module they wrote ONLY the moment, so the error
// column the source's figure drew bars from vanished and the derived figure
// silently lost its error bars. The rule, per tool (a scale propagates, a
// shift does not):
//
//   Units        y' = f*y     ->  sigma' = |f| * sigma   (y error, f = moment factor)
//                x' = g*x     ->  sigma_x' = |g| * sigma_x (a bound X error)
//   Background   y' = y - b(x) ->  sigma' = sigma         (the fitted background is
//                                                          NOT propagated: its own
//                                                          uncertainty is not included)
//                x unchanged   ->  sigma_x' = sigma_x
//
// An error whose meaning cannot be computed (the error column's declared unit
// contradicts the value it describes, or its target is a different X axis than
// the one the tool read) is DROPPED, never carried, and the tool says so.

import { compareUnits } from "./errorUnitEvidence";
import { figureSeedErrorBindings, type ErrorBinding } from "./errorRoles";
import type { DataStruct, Dataset } from "./types";

export interface CarriedColumn {
  /** The binding as the OUTPUT will hold it (channel assigned by `withCarriedErrors`). */
  role: ErrorBinding;
  label: string;
  unit: string;
  /** One value per output row. */
  values: number[];
}

export interface SourceError {
  /** The source binding (channel = the source's error column). */
  role: ErrorBinding;
  label: string;
  unit: string;
  /** The source column's values, row for row (as stored: sign and gaps included). */
  values: number[];
}

export interface SourceErrors {
  carried: SourceError[];
  /** Why bindings were not carried, one sentence each (empty when nothing was dropped). */
  dropped: string[];
}

const same = (a: ErrorBinding, b: ErrorBinding): boolean =>
  a.channel === b.channel && a.target === b.target && a.axis === b.axis && a.side === b.side;

/** The error columns bound to the plotted moment `yKey` (axis y) and to the X
 *  axis the tool read, `xChannel` (null = the worksheet's own x column; axis x).
 *  `data` supplies the rows the tool read, row-aligned with its output. */
export function sourceErrors(ds: Dataset, data: DataStruct, yKey: number, xChannel: number | null): SourceErrors {
  const carried: SourceError[] = [];
  const dropped: string[] = [];
  const bindings = figureSeedErrorBindings(ds).filter((b, i, all) => all.findIndex((o) => same(o, b)) === i);
  for (const b of bindings) {
    if (b.channel < 0 || b.channel >= ds.data.labels.length) continue;
    const label = ds.data.labels[b.channel] || `column ${b.channel + 1}`;
    const unit = ds.data.units[b.channel] ?? "";
    if (b.axis === "y") {
      if (b.target !== yKey) continue; // another series' error: not this output's
      if (compareUnits(unit, ds.data.units[yKey]) === "mismatch") {
        dropped.push(`"${label}" (${unit}) is not in the moment's unit (${ds.data.units[yKey]})`);
        continue;
      }
    } else {
      const isThisX = b.target === -1 ? xChannel === null : b.target === xChannel;
      if (!isThisX) {
        dropped.push(`"${label}" describes a different x axis than the one read`);
        continue;
      }
    }
    carried.push({ role: b, label, unit, values: data.values.map((row) => row[b.channel] ?? Number.NaN) });
  }
  return { carried, dropped };
}

/** The stale per-column metadata of the source, which no longer describes a rebuilt column set. */
const STALE_COLUMN_KEYS = [
  "origin_column_names", "column_designations", "column_comments",
  "all_column_names", "all_column_units", "y_column_indices", "error_roles", "label_rows",
] as const;

/** `data` (the moment as column 0) with the carried columns appended and their
 *  bindings recorded, as live roles and as `metadata.error_roles` (so a parser's
 *  stale declaration for the SOURCE channels never describes this output). */
export function withCarriedErrors(data: DataStruct, cols: readonly CarriedColumn[]): { data: DataStruct; errorRoles: ErrorBinding[] } {
  const errorRoles: ErrorBinding[] = cols.map((c, i) => ({
    ...c.role, channel: data.labels.length + i, target: c.role.axis === "x" ? -1 : 0,
  }));
  const metadata: Record<string, unknown> = { ...data.metadata };
  for (const key of STALE_COLUMN_KEYS) delete metadata[key];
  metadata.error_roles = errorRoles;
  return {
    errorRoles,
    data: {
      ...data,
      values: data.values.map((row, r) => [...row, ...cols.map((c) => c.values[r] ?? Number.NaN)]),
      labels: [...data.labels, ...cols.map((c) => c.label)],
      units: [...data.units, ...cols.map((c) => c.unit)],
      metadata,
    },
  };
}

/** Status-line wording for what happened to the source's error columns. */
export function carryNote(found: SourceErrors, how: string): string {
  const parts: string[] = [];
  if (found.carried.length) parts.push(`error column${found.carried.length > 1 ? "s" : ""} ${how}`);
  if (found.dropped.length) parts.push(`error column dropped: ${found.dropped.join("; ")}`);
  return parts.join("; ");
}

/** One sentence naming the source's bound error columns that a derived output
 *  does NOT carry, and why ("" when the source binds none). For the tools whose
 *  output cannot hold a meaningful error (a smoothed, interpolated, transformed
 *  or combined curve): the figure is told the error bars are gone, never left to
 *  look as if the output were exact. */
export function errorsNotCarriedNote(ds: Pick<Dataset, "data" | "errorRoles">, why: string): string {
  const labels = figureSeedErrorBindings(ds)
    .map((b) => (b.channel >= 0 && b.channel < ds.data.labels.length ? ds.data.labels[b.channel] || `column ${b.channel + 1}` : ""))
    .filter((l, i, all) => l && all.indexOf(l) === i);
  if (!labels.length) return "";
  return `error column${labels.length > 1 ? "s" : ""} not carried (${labels.map((l) => `"${l}"`).join(", ")}): ${why}`;
}

/** The status wording for a SHIFT that keeps the source's bound error columns untouched ("" when it binds none for the
 *  curve on `yKey` or an X error): the baseline's own uncertainty is not part of them. */
export function errorsKeptNote(ds: Pick<Dataset, "data" | "errorRoles">, yKey: number, what: string): string {
  const labels = figureSeedErrorBindings(ds)
    .filter((b) => b.axis === "x" || b.target === yKey)
    .map((b) => (b.channel >= 0 && b.channel < ds.data.labels.length ? ds.data.labels[b.channel] || `column ${b.channel + 1}` : ""))
    .filter((l, i, all) => l && all.indexOf(l) === i);
  if (!labels.length) return "";
  return `error column${labels.length > 1 ? "s" : ""} ${labels.map((l) => `"${l}"`).join(", ")} kept unchanged (${what} not included)`;
}
