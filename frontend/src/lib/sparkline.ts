// The worksheet's SPARKLINE row (lib/labelRowsView.ts, key "spark"): one small line per column, value against row order.
//
// What it draws: the column's values in row order, a missing cell breaking the line, rows left out of analysis (excluded by
// hand or by the sheet's filter: `droppedRows`) not drawn. A line is reduced to at most two points per pixel of width (the
// smallest and the largest value of each stretch of rows), so a column of 100,000 rows costs the same to draw as one of 300.
//
// COST: a column is read once per (sheet data, dropped rows) and its reductions are cached per width, so scrolling sideways
// builds only the columns that newly come into view and a repaint never walks the rows again. The cache is a WeakMap on
// the data's value matrix (a new matrix after any edit drops the old entry), holds at most `MAX_COLUMNS` columns of it, and
// is NOT keyed by what is drawn: the same column at the same width in another theme reuses it (colour is the painter's).

import type { DataStruct } from "./types";

export const MAX_COLUMNS = 64;
export const SPARK_HEIGHT = 22;

/** One drawn line: for a short column its points (NaN where a cell is missing, the line breaks there), for a long one each pixel's
 *  smallest and largest value. `lo` and `hi` bound the finite values (the vertical scale). */
export interface SparkLine {
  kind: "points" | "bins";
  /** points: `v[i]`; bins: `v[2i]` smallest and `v[2i+1]` largest of bin i, both NaN when the bin holds no value. */
  v: Float32Array;
  lo: number;
  hi: number;
}

interface Entry {
  series: Float32Array;
  lo: number;
  hi: number;
  lines: Map<number, SparkLine>;
}

const CACHE = new WeakMap<object, { drop: ReadonlySet<number> | undefined; cols: Map<number, Entry> }>();

/** The column `col` (-1 is X) in row order without the dropped rows; missing cells stay NaN. */
function seriesOf(data: Pick<DataStruct, "time" | "values">, col: number, drop: ReadonlySet<number> | undefined): Entry {
  const n = data.time.length;
  const out = new Float32Array(n);
  let k = 0;
  let lo = Infinity;
  let hi = -Infinity;
  for (let r = 0; r < n; r++) {
    if (drop?.has(r)) continue;
    const v = col < 0 ? data.time[r] : data.values[r]?.[col];
    const f = typeof v === "number" && Number.isFinite(v) ? v : Number.NaN;
    out[k++] = f;
    if (f < lo) lo = f;
    if (f > hi) hi = f;
  }
  return { series: out.subarray(0, k), lo, hi, lines: new Map() };
}

/** Is the line for this column and width already built? (A painter draws a built line at once and builds a missing one in a task of its own,
 *  so a sideways scroll that brings in several columns never builds them all inside one frame.) */
export function sparkBuilt(data: Pick<DataStruct, "values">, col: number, drop: ReadonlySet<number> | undefined, width: number): boolean {
  const slot = CACHE.get(data.values);
  return slot !== undefined && slot.drop === drop && slot.cols.get(col)?.lines.has(Math.max(1, Math.round(width))) === true;
}

/** The line for column `col` at `width` pixels: cached, so a repaint or a scroll never rebuilds it. `drop` must keep its identity
 *  while the dropped rows are the same (the caller memoizes it). */
export function sparkLine(data: Pick<DataStruct, "time" | "values">, col: number, drop: ReadonlySet<number> | undefined, width: number): SparkLine {
  let slot = CACHE.get(data.values);
  if (!slot || slot.drop !== drop) CACHE.set(data.values, (slot = { drop, cols: new Map() }));
  let e = slot.cols.get(col);
  if (!e) {
    if (slot.cols.size >= MAX_COLUMNS) slot.cols.delete(slot.cols.keys().next().value as number); // the oldest goes
    slot.cols.set(col, (e = seriesOf(data, col, drop)));
  }
  const w = Math.max(1, Math.round(width));
  let line = e.lines.get(w);
  if (!line) {
    line = reduce(e, w);
    e.lines.set(w, line);
  }
  return line;
}

function reduce(e: Entry, width: number): SparkLine {
  const n = e.series.length;
  if (n <= 2 * width) return { kind: "points", v: e.series, lo: e.lo, hi: e.hi };
  const v = new Float32Array(2 * width).fill(Number.NaN);
  for (let b = 0; b < width; b++) {
    let lo = Infinity;
    let hi = -Infinity;
    const to = Math.floor(((b + 1) * n) / width);
    for (let i = Math.floor((b * n) / width); i < to; i++) {
      const y = e.series[i];
      if (y < lo) lo = y; // NaN compares false: a missing cell never enters a bin
      if (y > hi) hi = y;
    }
    if (lo <= hi) [v[2 * b], v[2 * b + 1]] = [lo, hi];
  }
  return { kind: "bins", v, lo: e.lo, hi: e.hi };
}

/** The canvas path of `line` as runs of [x, y] pixel pairs: a run ends where a value (points) or a whole bin (bins) is missing.
 *  A column with one distinct value is drawn flat in the middle. */
export function sparkRuns(line: SparkLine, width: number, height: number, pad = 2): number[][] {
  const span = line.hi - line.lo;
  const y = (val: number) => (span > 0 ? height - pad - ((val - line.lo) / span) * (height - 2 * pad) : height / 2);
  const runs: number[][] = [];
  let run: number[] | null = null;
  const put = (x: number, val: number) => (run ??= []).push(x, y(val));
  const cut = () => {
    if (run) runs.push(run);
    run = null;
  };
  if (line.kind === "points") {
    const n = line.v.length;
    for (let i = 0; i < n; i++) {
      const val = line.v[i];
      if (Number.isNaN(val)) cut();
      else put(n > 1 ? (i / (n - 1)) * (width - 1) : width / 2, val);
    }
  } else {
    const bins = line.v.length / 2;
    for (let b = 0; b < bins; b++) {
      const [a, z] = [line.v[2 * b], line.v[2 * b + 1]];
      if (Number.isNaN(a)) cut();
      else {
        put(b, a);
        if (z !== a) put(b, z);
      }
    }
  }
  cut();
  return runs;
}
