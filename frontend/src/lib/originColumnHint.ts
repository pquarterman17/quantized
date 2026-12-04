// What an imported Origin column's number MEANS, when the book says so (`metadata.origin_column_formats`, written by the
// importer from the column's Date / Time format, io/origin_project/opj_books.py `column_format_hint`): a Date column holds
// Origin day numbers, a Time column a fraction of a day. Nothing is converted by itself (that is the importer lane's
// job): the grid marks the column and the Format dialog offers the conversion. Pure.

import { columnMetaAt } from "./columnmeta";
import type { NumberUnit } from "./columnTimeParse";
import type { DataStruct } from "./types";

/** The unit of column `col`'s numbers when the book formatted it as a Date or a Time, else null. */
export function originNumberUnit(data: Pick<DataStruct, "metadata">, col: number): Extract<NumberUnit, "origin-days" | "fraction-of-day"> | null {
  const short = columnMetaAt(data, col)?.shortName;
  const all = data.metadata?.["origin_column_formats"];
  if (short === undefined || !all || typeof all !== "object") return null;
  const hint = (all as Record<string, unknown>)[short];
  if (!hint || typeof hint !== "object") return null;
  const h = hint as { kind?: unknown; unit?: unknown };
  if (h.kind === "datetime" && h.unit === "origin_day_number") return "origin-days";
  if (h.kind === "time" && h.unit === "days") return "fraction-of-day";
  return null;
}

/** The mark's text for the header. */
export const DAY_NUMBER_MARK: Record<NonNullable<ReturnType<typeof originNumberUnit>>, { text: string; title: string }> = {
  "origin-days": { text: "day numbers", title: "Origin stored these as day numbers. Right-click, Format, Date turns them into dates." },
  "fraction-of-day": { text: "fractions of a day", title: "Origin stored these as fractions of a day. Right-click, Format, Time of day turns them into times." },
};
