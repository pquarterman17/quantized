// THE one reader of "what kind of column is this?": a date, a time of day, a month, a weekday, or plain numbers
// (null). Every place that used to ask `metadata.time_is_datetime` / `time_is_clock` asks here.
//
// What is READ, in this order: the importers' flags on the X column (`time_is_datetime`, `time_is_clock`), then
// `metadata.time_columns` (a value column the importer converted to a clock, keyed by its label), then the user's
// choice in `columnProps[col].format` (lib/columnTime.ts). What is SHOWN: the user's pattern always wins over the
// default of a flagged column, as long as it is a pattern of the same kind (a column the importer says holds dates
// is never shown as a time of day: the user's pattern of another kind is ignored there).
//
// A saved kind or pattern that is not in the closed lists reads as plain numbers (the sanitizer in
// lib/columnProps.ts drops it on open; this check covers a column built in memory).
//
// The server never sees `columnProps`: a request that draws a date axis carries the kind and pattern of the column in
// its spec, with today's metadata rule as the fallback.

import { AUTO, DEFAULT_PATTERN, type ColumnTime, isKnownPattern, isTimeKind } from "./columnTime";
import type { ColumnProps } from "./columnProps";

type Meta = Record<string, unknown> | undefined;

/** The kind the importers' flags give column `col` of a dataset with `metadata` and `labels`, or null. */
export function flagKind(metadata: Meta, labels: readonly string[], col: number): ColumnTime["kind"] | null {
  if (col < 0) return metadata?.["time_is_datetime"] === true ? "date" : metadata?.["time_is_clock"] === true ? "time" : null;
  const named = metadata?.["time_columns"];
  const label = labels[col];
  const entry = named && typeof named === "object" && label !== undefined ? (named as Record<string, unknown>)[label] : undefined;
  return entry === "clock" ? "time" : entry === "datetime" ? "date" : null; // "datetime": a second date column of a CSV or Excel import (io/_date_columns.py)
}

export interface KindSource {
  data: { metadata?: Meta; labels: readonly string[] };
  columnProps?: Record<number, ColumnProps>;
}

/** The kind and pattern of column `col` (-1 = X), or null for plain numbers. */
export function columnTimeKind(ds: KindSource, col: number): ColumnTime | null {
  const user = ds.columnProps?.[col]?.format;
  const chosen = user && isTimeKind(user.kind) && isKnownPattern(user.kind, user.pattern) ? { kind: user.kind, pattern: user.pattern } : null;
  const flag = flagKind(ds.data.metadata, ds.data.labels, col);
  if (flag) return { kind: flag, pattern: chosen?.kind === flag ? chosen.pattern : AUTO };
  return chosen;
}

/** The kind of the X column read from the flags only (a place that holds a `metadata` and no dataset). */
export function xFlagTime(metadata: Meta): ColumnTime | null {
  const kind = flagKind(metadata, [], -1);
  return kind ? { kind, pattern: AUTO } : null;
}

export { DEFAULT_PATTERN };
