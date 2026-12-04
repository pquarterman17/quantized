// The kinds of a date / time / month / weekday column and the closed lists of patterns each is shown in: the small part of
// lib/columnTime.ts that the always-loaded code needs (the saved-format check, the column reader, the figure spec). The
// drawing of a value in its pattern stays in lib/columnTime.ts, which only the worksheet loads.

export type TimeKind = "date" | "time" | "month" | "weekday";

/** A column's kind and the pattern it is shown in. `auto` (never saved) is the legacy look of a column that only carries
 *  the importers' flag: a date column reads as dates (date only when every value is midnight), a clock as HH:MM:SS. */
export interface ColumnTime {
  kind: TimeKind;
  pattern: string;
}

export const DATE_PATTERNS = [
  "YYYY-MM-DD",
  "YYYY-MM-DD HH:MM",
  "YYYY-MM-DD HH:MM:SS",
  "DD.MM.YYYY",
  "DD/MM/YYYY",
  "MM/DD/YYYY",
  "D MMM YYYY",
  "MMM YYYY",
  "YYYY",
] as const;
export const TIME_PATTERNS = ["HH:MM", "HH:MM:SS", "HH:MM:SS.sss", "h:MM AM/PM"] as const;
export const NAME_PATTERNS = ["number", "Mar", "March"] as const;

/** The pattern of a column that only carries an importer's flag (see ColumnTime). Never saved. */
export const AUTO = "auto";

export const TIME_KINDS: readonly TimeKind[] = ["date", "time", "month", "weekday"];

/** The patterns of `kind`, in the order the Format dialog lists them. */
export function patternsOf(kind: TimeKind): readonly string[] {
  return kind === "date" ? DATE_PATTERNS : kind === "time" ? TIME_PATTERNS : NAME_PATTERNS;
}

/** What a column of `kind` shows when the user has chosen no pattern. */
export const DEFAULT_PATTERN: Readonly<Record<TimeKind, string>> = {
  date: "YYYY-MM-DD HH:MM:SS",
  time: "HH:MM:SS",
  month: "number",
  weekday: "number",
};

export const isTimeKind = (k: unknown): k is TimeKind => typeof k === "string" && (TIME_KINDS as readonly string[]).includes(k);

/** Is `p` in the closed list of `kind`? (A saved pattern is checked here when it is read.) */
export const isKnownPattern = (kind: TimeKind, p: unknown): p is string => typeof p === "string" && patternsOf(kind).includes(p);


type Meta = Record<string, unknown> | undefined;

/** The kind the importers' flags give column `col` of a dataset with `metadata` and `labels`, or null. */
export function flagKind(metadata: Meta, labels: readonly string[], col: number): ColumnTime["kind"] | null {
  if (col < 0) return metadata?.["time_is_datetime"] === true ? "date" : metadata?.["time_is_clock"] === true ? "time" : null;
  const named = metadata?.["time_columns"];
  const label = labels[col];
  const entry = named && typeof named === "object" && label !== undefined ? (named as Record<string, unknown>)[label] : undefined;
  return entry === "clock" ? "time" : entry === "datetime" ? "date" : null; // "datetime": a second date column of a CSV or Excel import (io/_date_columns.py)
}

/** The kind of the X column read from the flags only (a place that holds a `metadata` and no dataset). */
export function xFlagTime(metadata: Meta): ColumnTime | null {
  const kind = flagKind(metadata, [], -1);
  return kind ? { kind, pattern: AUTO } : null;
}

