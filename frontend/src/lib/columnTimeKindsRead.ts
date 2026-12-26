// The half of lib/columnTimeKinds.ts that only lazy readers of a column call
// (bundle diet).

import { flagKind, type ColumnTime, type Meta, type TimeKind } from "./columnTimeKinds";

/** The pattern of a column that only carries an importer's flag (see ColumnTime). Never saved. */
export const AUTO = "auto";

export const TIME_KINDS: readonly TimeKind[] = ["date", "time", "month", "weekday"];

/** What a column of `kind` shows when the user has chosen no pattern. */
export const DEFAULT_PATTERN: Readonly<Record<TimeKind, string>> = {
  date: "YYYY-MM-DD HH:MM:SS",
  time: "HH:MM:SS",
  month: "number",
  weekday: "number",
};

export const isTimeKind = (k: unknown): k is TimeKind => typeof k === "string" && (TIME_KINDS as readonly string[]).includes(k);

/** The kind of the X column read from the flags only (a place that holds a `metadata` and no dataset). */
export function xFlagTime(metadata: Meta): ColumnTime | null {
  const kind = flagKind(metadata, [], -1);
  return kind ? { kind, pattern: AUTO } : null;
}
