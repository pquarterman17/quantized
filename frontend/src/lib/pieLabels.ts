// The names of a pie's slices: what the sheet shows for the label column, never
// the internal code of a category. One reader per kind of column, each the
// reader the rest of the app already uses:
//   * the X column: an Origin text X (`metadata.x_category_labels`), a date X
//     (`time_is_datetime`, the worksheet's date formatter), else the number in
//     the sheet's own format (`gridFormatters`);
//   * a categorical channel (`cat_levels`): its level text (`groupLevelLabel`);
//   * a text column kept beside the channels (`text_columns` /
//     `origin_text_columns`, `textColumnEntries`): index `-2 - k` for its k-th
//     entry, the `SigMarks` key convention;
//   * any other channel: the number in the column's own format.
// An empty name is the row number (1-based).

import { gridFormatters } from "./cellFormat";
import { groupLevelLabel, isCategoricalChannel } from "./categorical";
import { formatCellNumber, formatNumber, type ColumnProps } from "./columnProps";
import { textColumnEntries } from "./originTextColumnCells";
import type { DataStruct } from "./types";
/** One column a name pick offers (the workshops' `AuxColumn`, structurally). */
export interface AuxColumn { index: number; label: string }

/** `-2 - k`: the k-th text column kept beside the channels. */
export const textColumnKey = (k: number): number => -2 - k;
const textEntry = (data: DataStruct, col: number) => (col <= -2 ? textColumnEntries(data)[-2 - col] : undefined);

const blank = (t: string): boolean => t.trim() === "" || t.trim().toLowerCase() === "nan";

/** X holds category names (an Origin text X)? */
function xCategories(data: DataStruct): string[] | null {
  const cats = data.metadata?.["x_category_labels"];
  return Array.isArray(cats) && cats.length === data.time.length ? cats.map(String) : null;
}

/** A number as a label: in the format the user gave the column (Column Properties), else as the number itself
 *  (`1`, `2.5`): the worksheet's automatic grid style pads an integer column to `1.0000`, which names no slice. */
function numberLabel(v: number | undefined, props: ColumnProps | undefined): string {
  if (v == null || !Number.isFinite(v)) return "";
  return props?.format ? formatCellNumber(v, props.format, formatNumber) : String(Number(v.toPrecision(12)));
}

/** The label of `row` of `data` (an analysis view) under column `col`. */
export function pieLabelAt(data: DataStruct, col: number, row: number, props?: Record<number, ColumnProps>): string {
  const own = `row ${row + 1}`;
  let text: string;
  if (col <= -2) {
    const cell = textEntry(data, col)?.[1][row];
    text = cell == null ? "" : String(cell);
  } else if (col === -1) {
    const cats = xCategories(data);
    if (cats) text = cats[row];
    else {
      const date = data.metadata?.["time_is_datetime"] === true || (data.metadata?.["time_is_clock"] === true && "clock");
      text = date ? gridFormatters(data.time, data.values, props, date)(-1)(data.time[row]) : numberLabel(data.time[row], props?.[-1]);
    }
  } else if (isCategoricalChannel(data, col)) {
    text = groupLevelLabel(data, col, data.values[row]?.[col] ?? Number.NaN);
    if (text === "NaN") text = "";
  } else {
    text = numberLabel(data.values[row]?.[col], props?.[col]);
  }
  return blank(text) || text === "—" ? own : text;
}

/** The columns the label pick offers, by name: X (named for its names when it holds them), every channel, and the
 *  text columns kept beside them. */
export function pieLabelColumns(data: DataStruct): AuxColumn[] {
  const xName = String(data.metadata?.["x_column_name"] ?? "");
  const out: AuxColumn[] = [{ index: -1, label: xName || (xCategories(data) ? "X (categories)" : "X") }];
  data.labels.forEach((label, index) => out.push({ index, label }));
  textColumnEntries(data).forEach(([name], k) => {
    if (!data.labels.includes(name)) out.push({ index: textColumnKey(k), label: name });
  });
  return out;
}

/** The columns a ring can take: numbers (not categories, not text). */
export function pieValueColumns(data: DataStruct): AuxColumn[] {
  return [{ index: -1, label: String(data.metadata?.["x_column_name"] ?? "x") }, ...data.labels
    .map((label, index) => ({ label, index }))
    .filter((c) => !isCategoricalChannel(data, c.index))];
}

/** Where "Labels" starts: X when it holds names, else the first categorical channel, else the first text column,
 *  else X (the row numbers of a counter X, as before). */
export function defaultPieLabels(data: DataStruct): number {
  if (xCategories(data)) return -1;
  const cat = data.labels.findIndex((_, i) => isCategoricalChannel(data, i));
  if (cat >= 0) return cat;
  const text = textColumnEntries(data).findIndex(([name]) => !data.labels.includes(name));
  return text >= 0 ? textColumnKey(text) : -1;
}

/** The first channel that holds numbers (the default ring), else 0. */
export function defaultPieValue(data: DataStruct): number {
  const i = data.labels.findIndex((_, c) => !isCategoricalChannel(data, c));
  return i >= 0 ? i : 0;
}
