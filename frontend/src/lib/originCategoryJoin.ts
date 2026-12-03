// The one dataset of an Origin column chart over TEXT categories (`OriginFigure.bar_categories`,
// io/origin_project/opju_category_bars.py, ledger F-522). The importer proved the layer: one layer,
// upright, one plot group of column plots, every X a Text column. This builds what the Stat Stage
// bar chart reads from the LIVE books -- never a copy saved with the figure: one row per category,
// one channel per curve (its Y values joined BY THE CATEGORY TEXT, so a sheet in another order, a
// category it lacks, or another book still sits under its own category), the curve's error column
// beside it, and the categories as a categorical channel (`cat_levels`), the axis the chart names.
//
// `joinSeries` is the twin of `opju_category_bars.join_series`, pinned against it by
// `tests/fixtures/wire/category_join.json`. LAZY: only the Origin apply body imports this.

import { curveDisplayName, legendCaption } from "./originCurveText";
import type { ErrorBinding } from "./errorRoles";
import type { DataStruct, Dataset, OriginFigure } from "./types";

/** `metadata` flag of the dataset `categoryChartData` builds. */
export const CATEGORY_CHART = "origin_category_chart";

function meta(d: DataStruct): Record<string, unknown> {
  return (d.metadata ?? {}) as Record<string, unknown>;
}

/** The categories of text column `letter` of a book: cells trimmed, trailing blanks dropped; null when
 *  the book has no such Text column or a cell inside the list is blank (the importer's rule). */
export function categoryCells(d: DataStruct, letter: string): string[] | null {
  const text = meta(d).origin_text_columns as Record<string, unknown> | undefined;
  const raw = text && typeof text === "object" && Object.prototype.hasOwnProperty.call(text, letter) ? text[letter] : undefined;
  if (!Array.isArray(raw)) return null;
  const cells = raw.map((c) => String(c).trim());
  while (cells.length && !cells[cells.length - 1]) cells.pop();
  return cells.length && cells.every((c) => c) ? cells : null;
}

/** The chart's categories for text columns `lists`: the one list when all are equal (a repeated text is
 *  then a slot per row), else the union in first-seen order when no list repeats a text; null otherwise. */
export function joinCategories(lists: readonly (readonly string[])[]): string[] | null {
  if (!lists.length) return null;
  const first = lists[0];
  if (lists.every((l) => l.length === first.length && l.every((c, i) => c === first[i]))) return [...first];
  if (lists.some((l) => new Set(l).size !== l.length)) return null;
  return [...new Set(lists.flat())];
}

/** The categories and, per curve, its value under each (NaN: none): curve k's value for category c is
 *  `series[k]` at the row whose cell is c. */
export function joinSeries(
  lists: readonly (readonly string[])[],
  series: readonly (readonly number[])[],
): { categories: string[]; values: number[][] } | null {
  const categories = joinCategories(lists);
  if (!categories || lists.length !== series.length) return null;
  const values = lists.map((cells, k) => {
    const ys = series[k];
    const same = cells.length === categories.length && cells.every((c, i) => c === categories[i]);
    const row = new Map(cells.map((c, i) => [c, i] as const));
    return categories.map((c, i) => {
      const at = same ? i : row.get(c);
      return at !== undefined && at < ys.length ? ys[at] : NaN;
    });
  });
  return { categories, values };
}

const channelOf = (names: readonly string[], letter: string | undefined): number => (letter ? names.indexOf(letter) : -1);

/** The Stat Stage dataset of a category chart, or null when any part is not there: a curve whose book
 *  or Y column did not import, an X that is no longer a Text column, cells that do not join, an error
 *  column that is not a symmetric Y bar of the same book. `books`: every dataset of the import. The
 *  result's channels are `[category, y0, (err0,) y1, (err1,) ...]` in curve order; `errors` binds each
 *  error channel to its curve's. */
export function categoryChartData(
  figure: OriginFigure,
  books: readonly Dataset[],
): { data: DataStruct; errors: ErrorBinding[]; ys: number[] } | null {
  const curves = figure.curves ?? [];
  if (!curves.length) return null;
  const lists: string[][] = [];
  const ySeries: number[][] = [];
  const eSeries: (number[] | null)[] = [];
  const names: string[] = [];
  const units: string[] = [];
  const curveNames = curves.map((c) => {
    const ds = books.find((d) => String(meta(d.data).origin_book ?? "") === c.book);
    const ch = ds ? channelOf(namesOf(ds.data), c.y) : -1;
    return ds && ch >= 0 ? curveDisplayName(ds, c.y, ch) : undefined;
  });
  for (const [i, c] of curves.entries()) {
    const ds = books.find((d) => String(meta(d.data).origin_book ?? "") === c.book);
    if (!ds || !c.x) return null;
    const letters = namesOf(ds.data);
    const y = channelOf(letters, c.y);
    const cells = categoryCells(ds.data, c.x);
    if (y < 0 || !cells) return null;
    const err = c.yErr ? channelOf(letters, c.yErr) : -1;
    if (c.yErr && (err < 0 || err === y)) return null;
    lists.push(cells);
    ySeries.push(ds.data.values.map((row) => row[y] ?? NaN));
    eSeries.push(err >= 0 ? ds.data.values.map((row) => row[err] ?? NaN) : null);
    const caption = figure.legend_labels?.[i] ? legendCaption(figure.legend_labels[i], curveNames) : undefined;
    names.push(caption || curveNames[i] || `${c.book}: ${c.y}`);
    units.push(ds.data.units[y] ?? "");
  }
  const joined = joinSeries(lists, ySeries);
  const joinedErr = joinSeries(lists.filter((_, k) => eSeries[k]), eSeries.filter((s): s is number[] => !!s));
  if (!joined || (eSeries.some(Boolean) && !joinedErr)) return null;
  const n = joined.categories.length;
  const labels = ["category"];
  const unitList = [""];
  const columns: number[][] = [Array.from({ length: n }, (_, r) => r)];
  const errors: ErrorBinding[] = [];
  const ys: number[] = [];
  let e = 0;
  for (const [k, vals] of joined.values.entries()) {
    ys.push(columns.length);
    columns.push(vals);
    labels.push(names[k]);
    unitList.push(units[k]);
    const own = eSeries[k] ? (joinedErr as NonNullable<typeof joinedErr>).values[e++] : null;
    if (own) {
      errors.push({ channel: columns.length, target: columns.length - 1, axis: "y", side: "both" });
      columns.push(own);
      labels.push(`${names[k]} (error)`);
      unitList.push(units[k]);
    }
  }
  const codes = columns.map((_, j) => `c${j}`);
  const first = books.find((d) => String(meta(d.data).origin_book ?? "") === curves[0].book) as Dataset;
  const title = (meta(first.data).origin_text_column_labels as Record<string, { long_name?: string }> | undefined)?.[curves[0].x ?? ""]?.long_name;
  labels[0] = title || "category";
  return {
    data: {
      time: Array.from({ length: n }, (_, r) => r + 1),
      values: Array.from({ length: n }, (_, r) => columns.map((col) => col[r])),
      labels,
      units: unitList,
      cat_levels: { 0: joined.categories },
      metadata: {
        source_format: String(meta(first.data).source_format ?? "origin_opju"),
        [CATEGORY_CHART]: true,
        origin_column_names: codes,
        column_designations: Object.fromEntries(codes.map((c, j) => [c, errors.some((b) => b.channel === j) ? "Y-error" : "Y"])),
        x_column_name: "",
      },
    },
    errors,
    ys,
  };
}

function namesOf(d: DataStruct): string[] {
  const n = meta(d).origin_column_names;
  return Array.isArray(n) ? (n as unknown[]).map(String) : [];
}
