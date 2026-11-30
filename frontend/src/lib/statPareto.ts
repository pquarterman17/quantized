// Pareto chart of the Stat Stage: categories sorted by size, bars of a count (or a summed value)
// and a cumulative-percent line on a right axis. Pure math, no React / store / fetch.
// `calc/statplots_pareto.py` is the Python half (its docstring states every convention once);
// both draw the geometry pinned by `tests/fixtures/wire/stat_pareto.json`.

import { categoryLevels, isCategoricalChannel } from "./categorical";
import { resolveCategoryLabels } from "./barlayout";
import type { DataStruct } from "./types";

export const PARETO_MAX_CATEGORIES = 100;
export const BAR_WIDTH = 0.95; // of a category spacing (Origin's small gap), both renderers

export interface ParetoSeries {
  kind: "count" | "sum";
  labels: string[];
  values: number[];
  percent: number[];
  cumulative: number[];
  total: number;
}
export interface ParetoTable {
  rows: string[];
  columns: string[];
  cells: string[][];
}
export interface ParetoGeometry {
  x_domain: [number, number];
  y_domain: [number, number];
  y2_domain: [number, number];
  /** `[x0, x1, 0, value]`. */
  bars: [number, number, number, number][];
  /** The cumulative percent: from (-0.5, 0), category k at its bar's right edge, x = k + 0.5. */
  line: [number, number][];
  table?: ParetoTable;
}

/** The sorted categories. `values` null counts the rows; otherwise each category's bar is the sum
 *  of its finite values. Descending, ties in first-seen order; throws the reason it cannot draw. */
export function paretoSeries(labels: readonly string[], values: readonly number[] | null): ParetoSeries {
  if (values && values.length !== labels.length) throw new Error("labels and values must have the same length");
  // levels-allowlist: a per-label SUM table of the rows given, not a column's category levels (those come from
  // `categoryLevels` in `paretoRows`); a Pareto orders its categories by size, not by level order.
  const sums = new Map<string, number>();
  labels.forEach((lab, i) => {
    const x = values ? values[i] : 1;
    if (!Number.isFinite(x)) return;
    if (x < 0) throw new Error("a Pareto chart needs non-negative values");
    sums.set(lab, (sums.get(lab) ?? 0) + x);
  });
  if (!sums.size) throw new Error("no category has a finite value");
  const entries = [...sums].sort((a, b) => b[1] - a[1]); // stable: ties keep first-seen order
  if (entries.length > PARETO_MAX_CATEGORIES) {
    throw new Error(`${entries.length} categories exceed the Pareto limit of ${PARETO_MAX_CATEGORIES}; pick a column with fewer distinct categories`);
  }
  const vals = entries.map((e) => e[1]);
  const total = vals.reduce((a, b) => a + b, 0);
  if (!(total > 0)) throw new Error("the values sum to zero");
  let run = 0;
  return {
    kind: values ? "sum" : "count",
    labels: entries.map((e) => e[0]),
    values: vals,
    percent: vals.map((v) => (100 * v) / total),
    cumulative: vals.map((v) => (100 * (run += v)) / total),
    total,
  };
}

/** A table cell: 2 decimals, trailing zeros dropped (43.30 -> 43.3, 100.00 -> 100). */
export function cellText(x: number): string {
  const s = x.toFixed(2).replace(/0+$/, "").replace(/\.$/, "");
  return s === "" || s === "-0" ? "0" : s;
}

/** `valueLabel`: the summed column's name, the table's first row when summing (a count says "Count"; none says "Sum"). */
export function paretoGeometry(r: ParetoSeries, table = false, valueLabel?: string): ParetoGeometry {
  const half = BAR_WIDTH / 2;
  const geo: ParetoGeometry = {
    x_domain: [-0.5, r.values.length - 0.5],
    y_domain: [0, r.total],
    y2_domain: [0, 100],
    bars: r.values.map((v, k) => [k - half, k + half, 0, v]),
    line: [[-0.5, 0], ...r.cumulative.map((c, k): [number, number] => [k + 0.5, c])],
  };
  if (table) {
    geo.table = {
      rows: [r.kind === "count" ? "Count" : valueLabel || "Sum", "Percent", "Cum %"],
      columns: r.labels,
      cells: [r.values, r.percent, r.cumulative].map((col) => col.map(cellText)),
    };
  }
  return geo;
}

/** One category label per row of `data` (the category column's text, as every other Stat plot
 *  labels a level) and, for a sum, the value column's number; rows with no category drop out.
 *  `leftOut` counts those rows, except a row that has no value either (a sum's blank cell: nothing is lost). */
export function paretoRows(data: DataStruct, catCol: number, valueCol: number | null): { labels: string[]; values: number[] | null; leftOut: number } {
  const col = (c: number) => (c < 0 ? data.time : data.values.map((r) => r[c]));
  const by = col(catCol);
  const levels = categoryLevels(data, catCol);
  const text = resolveCategoryLabels(data, catCol, levels);
  const names = new Map(levels.map((l, i) => [l, text[i]]));
  const val = valueCol == null ? null : col(valueCol);
  const labels: string[] = [];
  const values: number[] = [];
  let leftOut = 0;
  by.forEach((code, i) => {
    const name = names.get(code);
    if (name === undefined) {
      if (!val || Number.isFinite(val[i])) leftOut += 1;
      return;
    }
    labels.push(name);
    if (val) values.push(val[i]);
  });
  return { labels, values: val ? values : null, leftOut };
}

/** Why `col` cannot be the value of a summed Pareto, or null. A text category is stored as level codes
 *  (0, 1, 2 ...): summing them draws a plausible chart of numbers that mean nothing. The picker, the draw and
 *  the export request (`value_categorical`, refused by the route with the same words) all call this. */
export function paretoValueRefusal(data: DataStruct, col: number, label: string): string | null {
  if (col < 0 || !isCategoricalChannel(data, col)) return null;
  return `"Sum of" needs a numeric column, and "${label}" holds text categories: pick a numeric column or count the rows`;
}
