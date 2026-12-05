// Changing a column to or from Complex (W23), beside lib/columnTypeData.ts. Pure; Undo is the store's snapshot.
//   to Complex: a number is `n + 0i`, a text cell is read as `a+bi` (lib/complexColumn.ts `readComplex`), a blank stays
//               blank; a text that is not a complex number becomes a blank cell (the dialog listed it first).
//   from Complex: a cell with imaginary part 0 is its real number, any other cell is the TEXT `a + bi`, and the imaginary
//               parts go (the dialog listed the cells with a non-zero imaginary part first); the column is then converted
//               on from Text and numbers.

import { cellTextAt, withCellTexts } from "./cellText";
import { type ComplexEdit, complexBase, IMAG_KEY, formatComplex, imagColumn, readComplex, withComplexCells, withoutImag } from "./complexColumn";
import type { ConvertOptions } from "./columnTypeData";
import type { DataStruct, Dataset } from "./types";

/** The cells of `col` that are complex numbers once read: one entry per row (null = blank), `bad` the rows whose text is not one. */
export function readCells(data: DataStruct, col: number): { cells: ({ re: number; im: number } | null)[]; bad: { row: number; shown: string; reason: string }[] } {
  const bad: { row: number; shown: string; reason: string }[] = [];
  const cells = data.values.map((row, r) => {
    const t = cellTextAt(data, r, col);
    if (t === undefined) return Number.isFinite(row[col]) ? { re: row[col], im: 0 } : null;
    const z = readComplex(t);
    if (z && "error" in z) {
      bad.push({ row: r, shown: t, reason: "not a complex number" });
      return null;
    }
    return z;
  });
  return { cells, bad };
}

export function toComplex(data: DataStruct, col: number, _o: ConvertOptions): DataStruct {
  const { cells } = readCells(data, col);
  const cleared = withCellTexts(data, cells.flatMap((_, row) => (cellTextAt(data, row, col) !== undefined ? [{ row, col, text: "" }] : [])));
  const edits: ComplexEdit[] = cells.map((z, row) => (z ? { row, col, re: z.re, im: z.im } : { row, col, re: Number.NaN, im: null }));
  return withComplexCells(cleared, edits);
}

export function complexToMixed(data: DataStruct, col: number): DataStruct {
  const im = imagColumn(data, col);
  const values = data.values.slice();
  const texts: { row: number; col: number; text: string }[] = [];
  data.values.forEach((row, r) => {
    const i = im?.[r];
    if (!Number.isFinite(row[col]) || typeof i !== "number" || !Number.isFinite(i) || i === 0) return;
    texts.push({ row: r, col, text: formatComplex(row[col], i) });
    values[r] = row.slice();
    values[r][col] = Number.NaN;
  });
  return withCellTexts({ ...withoutImag(data, col), values }, texts);
}

/** `data` for a FILE export (.opj, .ogs, CSV of the consolidated writers): every complex column is written as the PAIR the
 *  formats know, its real part where it stands and its imaginary part as a plain column `Im(Z)` appended after the last
 *  channel (so no index moves). Metadata lists that line up with the channels get a matching entry. The same object when
 *  there is no complex column. */
export function expandComplexForExport(data: DataStruct, props: Dataset["columnProps"]): DataStruct {
  const cols = Object.keys(props ?? {}).map(Number).filter((c) => props?.[c]?.type === "complex" && c >= 0 && c < data.labels.length).sort((a, b) => a - b);
  if (cols.length === 0) return data;
  const n = data.labels.length;
  const labels = [...data.labels];
  const units = [...data.units];
  const extra: { label: string; col: number }[] = cols.map((c) => ({ label: `Im(${complexBase(data.labels[c])})`, col: c }));
  for (const e of extra) {
    labels.push(e.label);
    units.push(data.units[e.col] ?? "");
  }
  const values = data.values.map((row, r) => [...row, ...extra.map((e) => imagColumn(data, e.col)?.[r] ?? Number.NaN)].map((v) => (typeof v === "number" ? v : Number.NaN)));
  const metadata: Record<string, unknown> = {};
  for (const [k, v] of Object.entries(data.metadata ?? {})) {
    if (k === IMAG_KEY) continue;
    metadata[k] = Array.isArray(v) && v.length === n ? [...v, ...extra.map((e) => (typeof v[e.col] === "string" ? e.label : v[e.col] === null ? null : ""))] : v;
  }
  return { ...data, labels, units, values, metadata };
}
