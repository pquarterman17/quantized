// Complex values through the worksheet reshapes: transpose, stack, unstack and join (audit 3.1, items 1 and 2).
// The prose version, with the table of output formats, is docs/complex_reshape_contract.md.
//
// THE CONTRACT (one for all four reshapes; the cell model itself is lib/complexColumn.ts, #1536)
//
//  VALUE + SIDECAR. A complex column is a channel whose REAL part is `values[row][channel]` and whose IMAGINARY part is
//  `metadata[IMAG_KEY][channel][row]` (a number, or null where blank). A reshape result is a complex column in exactly
//  the same shape: the real part in the output channel, the imaginary part in the output's own `IMAG_KEY` sidecar under
//  the OUTPUT channel index, and `columnProps[channel].type = "complex"` (`complexPatch`, set by computeTransform so the
//  committed worksheet and a pipeline replay both get it).
//
//  ONE MAPPING. Every output cell is read from its source cell by `cellPair(source, row, channel)`, which returns BOTH
//  parts together. The reshape decides WHERE a cell goes (join: the row each side matched; stack: row * n + j;
//  unstack: the key/category cell; transpose: row <-> channel) once, and that one placement writes the real part and
//  the imaginary part. Nothing recomputes the imaginary placement separately, so the parts cannot drift apart.
//
//  IDENTITY. The output channel is named for the same complex column: `Re(Z)` stays `Re(Z)` (join: a name that collides
//  with the other side reads `Re(Right: Z)`, never `Right: Re(Z)`, so its base is still readable); a column made by
//  stack/unstack/transpose is `Re(<its name>)` because the channel is the real part (`realLabel`).
//
//  UNITS. Both parts share the channel's unit, as in the source. Where a reshape already rewrites units (stack writes
//  "mixed", transpose carries none, unstack keeps the value column's unit) the imaginary part follows the same rule.
//
//  MISSING. A cell is complete only when both parts are numbers. If either is blank the cell is missing as a whole:
//  real NaN and imaginary null in the output (`cellPair`). A cell missing in only one part is therefore a missing
//  cell, never a half cell. This is the rule of lib/complexColumn.ts and of the Origin import (#1681, where Origin
//  itself keeps the other part): the app drops the lone part, the importer parks a lone real number as a masked cell.
//  A masked or code-missing cell is already blank in `values`, so it is blank in both parts of the result too.
//
//  DUPLICATION AND AGGREGATION. Stack repeats a source row once per selected channel and carries both parts of each.
//  Join keeps the FIRST row of a repeated key (the existing, warned first-row-wins rule) and carries both parts of
//  that same row. Unstack aggregates the real and the imaginary parts of the SAME contributing rows: `mean` is the
//  mean of each part (the mean of the complex numbers), `first`/`last` is one row's pair. A row whose value is missing
//  as a whole does not contribute.
//
//  FAIL CLOSED. Where a complex column would have to be treated as real, or as something it is not, the reshape REFUSES
//  before any result exists (the compute throws, so the live preview shows the reason and Create is not offered; a
//  pipeline replay stops with it). Nothing is created, and nothing is created real-only:
//    - a complex column as the join key, the unstack key or the unstack category (a key is one number; matching the
//      real part alone would pair or merge rows wrongly);
//    - stack of complex columns together with real ones (one Value column cannot be both);
//    - transpose of a sheet that mixes complex and real columns (a transposed column would mix complex and real cells).
//  Stacking only complex columns, or only real ones, transposing an all-complex or all-real sheet, joining on a real key
//  and unstacking a complex value column are all supported and lossless.
//
//  TEXT COLUMNS. Unchanged: the text and masked-cell handling of lib/transformTypeNotes.ts (join carries the non-key
//  text columns; the others do not, and say so before the sheet is made). A complex column does not change that.

import { complexBase, IMAG_KEY, imagColumn, realLabel } from "./complexColumn";
import type { DataStruct, Dataset } from "./types";

type Side = Record<number, (number | null)[]>;
type Key = number | string;

const finite = (v: unknown): v is number => typeof v === "number" && Number.isFinite(v);

/** The channels of `ds` that are complex: those with an imaginary sidecar column, ascending. */
export function complexChannels(ds: Pick<DataStruct, "metadata" | "labels">): number[] {
  const side = ds.metadata?.[IMAG_KEY] as Record<string, unknown> | undefined;
  if (!side) return [];
  return Object.keys(side)
    .map(Number)
    .filter((c) => Number.isInteger(c) && c >= 0 && c < ds.labels.length && Array.isArray(side[c]))
    .sort((a, b) => a - b);
}

/** THE ONE READER of a source cell: both parts together, and a cell with either part blank is missing as a whole. */
export function cellPair(ds: Pick<DataStruct, "values" | "metadata">, row: number, channel: number): [number, number | null] {
  const re = ds.values[row]?.[channel] ?? Number.NaN;
  const im = imagColumn(ds, channel)?.[row] ?? null;
  return finite(re) && finite(im) ? [re, im] : [Number.NaN, null];
}

/** Column `key` (-1 = X) as the reshapes key and aggregate on it: a complex channel reads as missing where its cell is
 *  missing as a whole, so a real part whose partner is blank is never counted. Other columns are returned as they are. */
export function wholeColumn(ds: DataStruct, key: number): number[] {
  if (key < 0) return ds.time;
  return complexChannels(ds).includes(key) ? ds.values.map((_, r) => cellPair(ds, r, key)[0]) : ds.values.map((row) => row[key]);
}

const named = (ds: DataStruct, cols: readonly number[]): string => cols.map((c) => `"${ds.labels[c] ?? `column ${c + 1}`}"`).join(", ");
const is = (n: number) => (n === 1 ? "is" : "are");

/** Why a join must be refused, or null. A key is matched as one value. */
export function joinRefusal(left: DataStruct, right: DataStruct, leftKey: Key, rightKey: Key): string | null {
  for (const [ds, key, side] of [[left, leftKey, "left"], [right, rightKey, "right"]] as const) {
    if (typeof key === "number" && key >= 0 && complexChannels(ds).includes(key)) {
      return `Join not created: the ${side} key ${named(ds, [key])} is a complex column. A key is matched as one number, and matching the real part alone would pair rows that differ in the imaginary part. Pick a real column (or the X) as the key.`;
    }
  }
  return null;
}

/** Why a stack must be refused, or null. `selected` is the stack's own filtered, de-duplicated channel list. */
export function stackRefusal(ds: DataStruct, selected: readonly number[]): string | null {
  const cx = complexChannels(ds);
  const complex = selected.filter((c) => cx.includes(c));
  if (complex.length === 0 || complex.length === selected.length) return null;
  const real = selected.filter((c) => !cx.includes(c));
  return `Stack not created: ${named(ds, complex)} ${is(complex.length)} complex and ${named(ds, real)} ${is(real.length)} real, and one Value column cannot hold both. Stack the complex columns on their own and the real ones on their own.`;
}

/** Why an unstack must be refused, or null. The value column may be complex; the key and the category may not. */
export function unstackRefusal(ds: DataStruct, key: number, category: Key): string | null {
  const cx = complexChannels(ds);
  for (const [col, role] of [[key, "key"], [category, "category"]] as const) {
    if (typeof col === "number" && col >= 0 && cx.includes(col)) {
      return `Unstack not created: the ${role} ${named(ds, [col])} is a complex column. A ${role} is matched as one value, and using the real part alone would merge rows that differ in the imaginary part. Pick a real column as the ${role}.`;
    }
  }
  return null;
}

/** Why a transpose must be refused, or null. Every output column holds one source row across ALL source columns. */
export function transposeRefusal(ds: DataStruct): string | null {
  const cx = complexChannels(ds);
  if (cx.length === 0 || cx.length === ds.labels.length) return null;
  const real = ds.labels.map((_, c) => c).filter((c) => !cx.includes(c));
  return `Transpose not created: ${named(ds, cx)} ${is(cx.length)} complex and ${named(ds, real)} ${is(real.length)} real, so a transposed column would mix complex and real cells. Transpose a sheet whose columns are all complex or all real (Extract the columns you want first).`;
}

/** The result's imaginary sidecar spread into `metadata`; unchanged when there is none. */
export function withImag(metadata: Record<string, unknown>, imag: Side): Record<string, unknown> {
  return Object.keys(imag).length ? { ...metadata, [IMAG_KEY]: imag } : metadata;
}

/** The label of an output channel that holds a complex column named `name`. */
export const complexLabel = (name: string): string => realLabel(complexBase(name));

/** A right-hand join column whose name collides with the left's: `Right: Z` for a real column, `Re(Right: Z)` for `Re(Z)`. */
export const rightCollisionLabel = (name: string, complex: boolean): string => (complex ? realLabel(`Right: ${complexBase(name)}`) : `Right: ${name}`);

/** Transpose of an all-complex sheet: source cell (row r, channel c) lands at output row c, channel r, both parts. */
export function transposeComplex(ds: DataStruct): { values: number[][]; imag: Side } {
  const rows = ds.values.length;
  const channels = ds.labels.length;
  const values = Array.from({ length: channels }, () => new Array<number>(rows));
  const imag: Side = {};
  for (let r = 0; r < rows; r += 1) {
    imag[r] = new Array<number | null>(channels);
    for (let c = 0; c < channels; c += 1) {
      const [re, im] = cellPair(ds, r, c);
      values[c][r] = re;
      imag[r][c] = im;
    }
  }
  return { values, imag };
}

/** Stack of all-complex channels: output row `row * n + j` is source row `row` of `selected[j]`, in output channel 1. */
export function stackComplex(ds: DataStruct, selected: readonly number[]): { values: number[][]; time: number[]; imag: Side } {
  const time: number[] = [];
  const values: number[][] = [];
  const im: (number | null)[] = [];
  for (let row = 0; row < ds.time.length; row += 1) {
    for (const channel of selected) {
      const [re, i] = cellPair(ds, row, channel);
      time.push(ds.time[row]);
      values.push([channel, re]);
      im.push(i);
    }
  }
  return { values, time, imag: { 1: im } };
}

/** One join side's complex channels, written into the joined `values` over the real numbers the join already placed:
 *  output channel `at + j` is source channel `channels[j]`, read from source row `rowOf[k]` of joined row k. */
export function joinComplexInto(values: number[][], imag: Side, side: { ds: DataStruct; channels: readonly number[]; rowOf: readonly (number | undefined)[]; at: number }): void {
  const cx = complexChannels(side.ds);
  side.channels.forEach((c, j) => {
    if (c < 0 || !cx.includes(c)) return;
    const col = side.at + j;
    imag[col] = side.rowOf.map((row, k) => {
      const [re, im] = row === undefined ? [Number.NaN, null] : cellPair(side.ds, row, c);
      values[k][col] = re;
      return im;
    });
  });
}

/** `columnProps` marking every channel of `data` that holds an imaginary sidecar as complex (the dataset-level half). */
export function complexPatch(data: DataStruct): Partial<Dataset> | undefined {
  const cx = complexChannels(data);
  if (cx.length === 0) return undefined;
  return { columnProps: Object.fromEntries(cx.map((c) => [c, { type: "complex" as const }])) };
}
