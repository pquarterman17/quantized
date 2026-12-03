// "Is this axis title the OWN name of the column that names the axis?" -- the one pure rule behind an axis title that follows
// its plot (store/axisTitleFollow.ts). An Origin page opens with its automatic title as text ("Maximum Stress (MPa)", F-500);
// when the user then plots another column, that text names a column that is no longer there. Nothing is stored to tell an
// automatic title from a typed one: a title that equals the name the axis had (long name or short name, with or without
// "(unit)") WAS the column's own and follows to the new first column; any other text was typed and stays. A user who typed
// exactly the column's name gets what they mean, after a save and reopen as well, and for a page an older build applied.
//
// A column's name is read the way the apply names it (`lib/originAxisTitles.ts`): the Long Name, else the Short Name; an
// overlay column's "Book: " prefix and the " (2)" a repeated name gets are not part of it.

import type { Dataset } from "./types";

export interface ColName {
  long: string;
  short: string;
  unit: string;
}

const BOOK_PREFIX = /^[^:]*: /;
const DEDUPED = /^(.*) \((\d+)\)$/;

type Meta = Record<string, unknown>;
const text = (v: unknown): string => (typeof v === "string" ? v : "");

/** The name of value column `ch` of `ds`; null when there is no such column. */
export function channelName(ds: Dataset | undefined, ch: number): ColName | null {
  const d = ds?.data;
  if (!d || ch < 0 || ch >= d.labels.length) return null;
  const meta = (d.metadata ?? {}) as Meta;
  const overlay = meta.origin_overlay === true;
  const bare = d.labels.map((l) => (overlay ? l.replace(BOOK_PREFIX, "") : l));
  const raw = !overlay && Array.isArray(meta.origin_column_labels) ? text((meta.origin_column_labels as unknown[])[ch]) : "";
  // The label is what a rename edits (`origin_column_labels` is the name as imported): the " (2)" goes only where it is a
  // dedupe, an earlier column or the imported name carries the bare one.
  const m = DEDUPED.exec(bare[ch] ?? "");
  const own = m && (bare.slice(0, ch).includes(m[1]!) || raw === m[1]) ? m[1]! : (bare[ch] ?? "");
  const names = !overlay && Array.isArray(meta.origin_column_names) ? (meta.origin_column_names as unknown[]).map(text) : [];
  const short = names[ch] ?? "";
  return { long: own === short ? "" : own, short, unit: d.units[ch] ?? "" };
}

/** The name of the plot's X: value channel `xKey`, else the sheet's own X column, else the row number. */
export function xColumnName(ds: Dataset | undefined, xKey: number | null): ColName | null {
  if (!ds) return null;
  if (xKey !== null && xKey >= 0) return channelName(ds, xKey);
  if (xKey !== null) return null; // a category or computed X: no column to name
  const meta = (ds.data.metadata ?? {}) as Meta;
  const short = text(meta.x_column_name);
  if (!short) return { long: "Row Numbers", short: "", unit: "" };
  const long = text(meta.x_column_long);
  return { long: long === short ? "" : long, short, unit: text(meta.x_column_unit) };
}

/** The automatic title of a column: its Long Name (Short Name when none), then "(unit)". */
export function autoName(c: ColName): string {
  const name = c.long || c.short;
  return c.unit ? `${name} (${c.unit})`.trim() : name;
}

/** Whether `title` is `c`'s own: its long name or short name, with or without its unit, or the unit alone. */
export function isOwnTitle(title: string, c: ColName): boolean {
  const t = title.trim();
  if (!t) return false;
  const names = [c.long, c.short].filter(Boolean);
  const own = [...names, ...(c.unit ? [...names.map((n) => `${n} (${c.unit})`), `(${c.unit})`] : [])];
  return own.includes(t);
}

/** The title an axis takes when its first column goes from `prev` to `next`: `next`'s automatic name when `title` was
 *  `prev`'s own, else null (the title says something else: it was typed, and stays). */
export function followedTitle(title: string, prev: ColName | null, next: ColName | null): string | null {
  if (!prev || !next || !isOwnTitle(title, prev)) return null;
  const to = autoName(next);
  return to && to !== autoName(prev) ? to : null;
}
