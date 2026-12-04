// A matrix as numbers: build one from a block of a worksheet, read one back out of a dataset, and the conversions between a matrix,
// XYZ columns and a worksheet block. Pure: no store, no React, no network (the store half is store/matrixActions.ts).
//
// A matrix IS a native-grid map dataset (the one `io/_array_books.grid_map_datastruct` builds on the backend and Map gridding's
// outputs already are): rows run Y-outer, X-inner over the columns [X, Y, Z], `metadata.map_shape = [ny, nx]`, `map_grid = "native"`.
// There is no second matrix type: the Map tab, cuts, exports and the importer's matrix books all read this one shape.
//
// Axes. A block has two sides: the values ACROSS its columns and the values DOWN its rows. Untransposed, X is across and Y is down;
// transposed, the block's rows become the matrix's columns (X is down, Y is across, Z is turned). Each side comes from one source
// (`AcrossSpec` / `DownSpec`). Every axis must be finite and strictly rising or falling; uneven spacing and descending order are kept
// as they stand. A header that is not a number refuses, naming it. A missing cell stays missing (NaN), never zero.

import type { DataStruct } from "./types";

/** At most this many cells in one matrix (the same limit as the backend's `MAX_MAP_POINTS`: every cell is a row on the wire). */
export const MATRIX_MAX_CELLS = 2048 * 2048;

export type LabelField = "name" | "units" | "comment";

export type AcrossSpec =
  | { kind: "label"; field: LabelField }
  | { kind: "firstRow" }
  | { kind: "range"; from: number; to: number }
  | { kind: "index" };

export type DownSpec = { kind: "column"; col: number } | { kind: "range"; from: number; to: number } | { kind: "index" };

export interface MatrixSpec {
  /** Value columns of the block (-1 is the worksheet's X column), ascending and distinct. */
  cols: readonly number[];
  /** Source rows of the block in the order the matrix takes them. */
  rows: readonly number[];
  across: AcrossSpec;
  down: DownSpec;
  transposed: boolean;
}

/** What a build reads from a worksheet. */
export interface BlockSource {
  rowCount: number;
  /** The cell at a SOURCE row and column (-1 = X column); NaN when missing. */
  cell: (row: number, col: number) => number;
  /** A column's header text for a label row ("" when it has none). */
  header: (col: number, field: LabelField) => string;
  /** The column's name, for messages. */
  colName: (col: number) => string;
  /** A text or categorical column: its cells are not numbers. */
  isText: (col: number) => boolean;
}

export interface Grid {
  x: number[];
  y: number[];
  /** `z[j][i]` sits at `(x[i], y[j])`. */
  z: number[][];
}

export type Built<T> = ({ ok: true } & T) | { ok: false; reason: string };

const FIELD_NAME: Record<LabelField, string> = { name: "column names", units: "units", comment: "comments" };

/** Why `v` cannot be an axis, or null: finite, at least one value, strictly rising or strictly falling. */
export function axisRefusal(v: readonly number[], what: string): string | null {
  if (v.length === 0) return `${what}: no values`;
  const bad = v.findIndex((n) => !Number.isFinite(n));
  if (bad >= 0) return `${what}: value ${bad + 1} is missing or not a number`;
  if (v.length < 2) return null;
  const up = v[1]! > v[0]!;
  for (let i = 1; i < v.length; i++) {
    if (v[i] === v[i - 1]) return `${what}: values ${i} and ${i + 1} are equal (${v[i]}); an axis must rise or fall throughout`;
    if (v[i]! > v[i - 1]! !== up) return `${what}: it does not rise or fall throughout (values ${i}, ${i + 1} and ${i + 2} change direction)`;
  }
  return null;
}

/** A header read as one plain number ("12.5", "-3e2"), or NaN. Units, brackets and thousands separators are not guessed. */
function headerNumber(text: string): number {
  const t = text.trim();
  return /^[+-]?(\d+\.?\d*|\.\d+)([eE][+-]?\d+)?$/.test(t) ? Number(t) : NaN;
}

function linspace(from: number, to: number, n: number): number[] {
  return Array.from({ length: n }, (_v, i) => (n === 1 ? from : from + ((to - from) * i) / (n - 1)));
}

/** The block's two axes and its cells. */
export function buildGrid(src: BlockSource, spec: MatrixSpec): Built<{ grid: Grid }> {
  const { cols, rows, across, down } = spec;
  if (cols.length === 0 || rows.length === 0) return { ok: false, reason: "select cells first: the block has no rows or no columns" };
  if (new Set(cols).size !== cols.length || new Set(rows).size !== rows.length) return { ok: false, reason: "the block repeats a row or a column" };
  const outside = rows.find((r) => !Number.isInteger(r) || r < 0 || r >= src.rowCount);
  if (outside !== undefined) return { ok: false, reason: `row ${outside + 1} is outside the worksheet` };
  const text = cols.find((c) => src.isText(c));
  if (text !== undefined) return { ok: false, reason: `column “${src.colName(text)}” holds text, not numbers: leave it out of the block` };

  const headRow = across.kind === "firstRow" ? rows[0]! : null;
  const zRows = headRow === null ? rows : rows.slice(1);
  if (zRows.length === 0) return { ok: false, reason: "the first row is the X values, so the block needs at least one more row for the data" };

  let acrossVals: number[];
  if (across.kind === "label") {
    acrossVals = cols.map((c) => {
      const text = src.header(c, across.field);
      const n = headerNumber(text);
      return n;
    });
    const bad = acrossVals.findIndex((n) => !Number.isFinite(n));
    if (bad >= 0) {
      const shown = src.header(cols[bad]!, across.field);
      return { ok: false, reason: `the ${FIELD_NAME[across.field]} of the columns are not all numbers: “${shown || "(empty)"}” (column “${src.colName(cols[bad]!)}”) is not` };
    }
  } else if (across.kind === "firstRow") {
    acrossVals = cols.map((c) => src.cell(headRow!, c));
  } else if (across.kind === "range") {
    if (!Number.isFinite(across.from) || !Number.isFinite(across.to) || across.from === across.to) return { ok: false, reason: "the range across the columns needs two different numbers" };
    acrossVals = linspace(across.from, across.to, cols.length);
  } else {
    acrossVals = cols.map((_c, i) => i + 1);
  }

  let downVals: number[];
  if (down.kind === "column") {
    if (cols.includes(down.col)) return { ok: false, reason: `column “${src.colName(down.col)}” is both the Y values and part of the block: leave it out of the selected columns` };
    if (src.isText(down.col)) return { ok: false, reason: `column “${src.colName(down.col)}” holds text, so it cannot give the values down the rows` };
    downVals = zRows.map((r) => src.cell(r, down.col));
  } else if (down.kind === "range") {
    if (!Number.isFinite(down.from) || !Number.isFinite(down.to) || down.from === down.to) return { ok: false, reason: "the range down the rows needs two different numbers" };
    downVals = linspace(down.from, down.to, zRows.length);
  } else {
    downVals = zRows.map((_r, i) => i + 1);
  }

  const across0 = spec.transposed ? "Y" : "X";
  const down0 = spec.transposed ? "X" : "Y";
  const a = axisRefusal(acrossVals, `${across0} (across the columns)`);
  if (a) return { ok: false, reason: a };
  const d = axisRefusal(downVals, `${down0} (down the rows)`);
  if (d) return { ok: false, reason: d };
  if (cols.length * zRows.length > MATRIX_MAX_CELLS) {
    return { ok: false, reason: `the block has ${(cols.length * zRows.length).toLocaleString()} cells; a matrix holds at most ${MATRIX_MAX_CELLS.toLocaleString()}` };
  }

  // sheet orientation: one array per ROW of the block
  const sheetZ = zRows.map((r) => cols.map((c) => src.cell(r, c)));
  if (!spec.transposed) return { ok: true, grid: { x: acrossVals, y: downVals, z: sheetZ } };
  const turned = cols.map((_c, i) => sheetZ.map((row) => row[i]!));
  return { ok: true, grid: { x: downVals, y: acrossVals, z: turned } };
}

/** A grid as the matrix dataset (rows Y-outer, X-inner over [X, Y, Z]), with `meta` merged into its metadata. */
export function gridDataStruct(grid: Grid, labels: { x: string; y: string; z: string }, meta: Record<string, unknown> = {}): DataStruct {
  const nx = grid.x.length;
  const ny = grid.y.length;
  const values: number[][] = [];
  for (let j = 0; j < ny; j++) for (let i = 0; i < nx; i++) values.push([grid.x[i]!, grid.y[j]!, grid.z[j]![i]!]);
  return {
    time: values.map((r) => r[0]!),
    values,
    labels: [labels.x, labels.y, labels.z],
    units: ["", "", ""],
    metadata: {
      ...meta,
      is2D: true,
      map_shape: [ny, nx],
      map_grid: "native",
      x_column_name: labels.x,
      axis1_name: labels.y,
      axis2_name: labels.x,
      origin_matrix: { rows: ny, cols: nx, x_range: [grid.x[0]!, grid.x[nx - 1]!], y_range: [grid.y[0]!, grid.y[ny - 1]!], coordinates_recovered: true },
    },
  };
}

/** The grid of a matrix dataset, or null when it is not one (no `map_shape`, a different row count, or rows that are not laid out
 *  Y-outer / X-inner with each row's X and Y matching its cell). Nothing is guessed. */
export function readGrid(data: DataStruct): Grid | null {
  const shape = data.metadata["map_shape"];
  if (!Array.isArray(shape) || shape.length !== 2 || data.labels.length < 3) return null;
  const [ny, nx] = shape.map((n) => Number(n)) as [number, number];
  if (!Number.isInteger(ny) || !Number.isInteger(nx) || ny < 1 || nx < 1 || ny * nx !== data.values.length) return null;
  const x = Array.from({ length: nx }, (_v, i) => data.values[i]![0]!);
  const y = Array.from({ length: ny }, (_v, j) => data.values[j * nx]![1]!);
  const z: number[][] = [];
  for (let j = 0; j < ny; j++) {
    const row: number[] = [];
    for (let i = 0; i < nx; i++) {
      const cell = data.values[j * nx + i]!;
      if (!Object.is(cell[0], x[i]) && !(Number.isNaN(cell[0]!) && Number.isNaN(x[i]!))) return null;
      if (!Object.is(cell[1], y[j]) && !(Number.isNaN(cell[1]!) && Number.isNaN(y[j]!))) return null;
      row.push(cell[2]!);
    }
    z.push(row);
  }
  return { x, y, z };
}

/** A matrix's cells and axes, from XYZ columns. Every distinct X and Y value is a column and a row of the grid (ascending), the cell
 *  is the Z of its point, and a combination no row holds stays missing. Two rows at one point refuse: no value is chosen for you. */
export function xyzToGrid(xs: readonly number[], ys: readonly number[], zs: readonly number[]): Built<{ grid: Grid; skipped: number }> {
  const n = Math.min(xs.length, ys.length, zs.length);
  const keep: number[] = [];
  let skipped = 0;
  for (let r = 0; r < n; r++) {
    if (Number.isFinite(xs[r]) && Number.isFinite(ys[r])) keep.push(r);
    else skipped++;
  }
  if (keep.length === 0) return { ok: false, reason: "no row has a number for both X and Y" };
  const ax = [...new Set(keep.map((r) => xs[r]!))].sort((a, b) => a - b);
  const ay = [...new Set(keep.map((r) => ys[r]!))].sort((a, b) => a - b);
  if (ax.length * ay.length > MATRIX_MAX_CELLS) return { ok: false, reason: `${ax.length} X values by ${ay.length} Y values is more cells than a matrix holds (${MATRIX_MAX_CELLS.toLocaleString()})` };
  const ix = new Map(ax.map((v, i) => [v, i] as const));
  const iy = new Map(ay.map((v, i) => [v, i] as const));
  const z = ay.map(() => ax.map(() => NaN));
  const filled = ay.map(() => ax.map(() => false));
  for (const r of keep) {
    const i = ix.get(xs[r]!)!;
    const j = iy.get(ys[r]!)!;
    if (filled[j]![i]) return { ok: false, reason: `rows ${r + 1} and an earlier row both give a value at X ${xs[r]}, Y ${ys[r]}: the points are not a grid` };
    filled[j]![i] = true;
    z[j]![i] = zs[r]!;
  }
  return { ok: true, grid: { x: ax, y: ay, z }, skipped };
}

/** The matrix's grid with X and Y replaced by `from..to` spacing (the cells do not move). */
export function withLimits(grid: Grid, xr: readonly [number, number], yr: readonly [number, number]): Built<{ grid: Grid }> {
  for (const [what, [a, b]] of [["X", xr], ["Y", yr]] as const) {
    if (!Number.isFinite(a) || !Number.isFinite(b)) return { ok: false, reason: `${what}: both limits must be numbers` };
  }
  if (grid.x.length > 1 && xr[0] === xr[1]) return { ok: false, reason: "X: the two limits are equal, but the matrix has more than one column" };
  if (grid.y.length > 1 && yr[0] === yr[1]) return { ok: false, reason: "Y: the two limits are equal, but the matrix has more than one row" };
  return { ok: true, grid: { x: linspace(xr[0], xr[1], grid.x.length), y: linspace(yr[0], yr[1], grid.y.length), z: grid.z } };
}

/** The matrix resized to `nx` columns by `ny` rows: smaller drops the last columns / rows; bigger adds missing cells, and the axes go on
 *  with their last step (1 for an axis of one value). Existing cells keep their values and their axis values. */
export function resized(grid: Grid, nx: number, ny: number): Built<{ grid: Grid }> {
  if (!Number.isInteger(nx) || !Number.isInteger(ny) || nx < 1 || ny < 1) return { ok: false, reason: "the size needs a whole number of columns and rows, at least 1 each" };
  if (nx * ny > MATRIX_MAX_CELLS) return { ok: false, reason: `${nx} by ${ny} is ${(nx * ny).toLocaleString()} cells; a matrix holds at most ${MATRIX_MAX_CELLS.toLocaleString()}` };
  const grow = (a: readonly number[], n: number): number[] => {
    if (n <= a.length) return a.slice(0, n);
    const step = a.length > 1 ? a[a.length - 1]! - a[a.length - 2]! : 1;
    const out = [...a];
    while (out.length < n) out.push(out[out.length - 1]! + step);
    return out;
  };
  const z = Array.from({ length: ny }, (_v, j) => Array.from({ length: nx }, (_w, i) => grid.z[j]?.[i] ?? NaN));
  return { ok: true, grid: { x: grow(grid.x, nx), y: grow(grid.y, ny), z } };
}

/** A matrix as a worksheet block: the Y values down the X column, one column per matrix column named by its X value. Reading it back
 *  with "Map from this range" (X from the column names, Y from the X column) gives the same numbers. */
export function gridToBlock(grid: Grid, yName: string, zName: string): DataStruct {
  return {
    time: [...grid.y],
    values: grid.z.map((row) => [...row]),
    labels: grid.x.map((v) => String(v)),
    units: grid.x.map(() => zName),
    metadata: { x_column_name: yName },
  };
}

/** The same cells as a dataset of XYZ columns, one row per cell in matrix order (missing cells stay as rows with a missing Z). It is
 *  NOT marked as a map: it is a plain table. */
export function gridToXyz(grid: Grid, labels: { x: string; y: string; z: string }): DataStruct {
  const rows: number[][] = [];
  for (let j = 0; j < grid.y.length; j++) for (let i = 0; i < grid.x.length; i++) rows.push([grid.x[i]!, grid.y[j]!, grid.z[j]![i]!]);
  return { time: rows.map((_r, i) => i), values: rows, labels: [labels.x, labels.y, labels.z], units: ["", "", ""], metadata: { x_column_name: "row" } };
}

/** A short hash of a grid (axes and every cell, missing cells all alike), to tell whether a rebuild gives the same matrix. */
export function gridHash(grid: Grid): string {
  const scratch = new Float64Array(1);
  const words = new Uint32Array(scratch.buffer);
  let a = 0x811c9dc5;
  let b = 0x9747b28c;
  const mix = (v: number): void => {
    scratch[0] = Number.isFinite(v) ? v + 0 : NaN;
    for (const w of words) {
      a = Math.imul(a ^ w, 0x01000193);
      b = Math.imul(b ^ w, 0x5bd1e995);
      b ^= b >>> 15;
    }
  };
  mix(grid.x.length);
  mix(grid.y.length);
  grid.x.forEach(mix);
  grid.y.forEach(mix);
  for (const row of grid.z) row.forEach(mix);
  return `${(a >>> 0).toString(16).padStart(8, "0")}${(b >>> 0).toString(16).padStart(8, "0")}`;
}
