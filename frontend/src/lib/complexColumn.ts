// A complex column (W23): one worksheet column whose cells are `a + bi`.
//
// STORED as a value channel, so selection, hide, freeze, width, delete, sort and every row operation are the ones every
// column has: the REAL part is the channel itself (`data.values`), the IMAGINARY part is the sidecar `IMAG_KEY`,
// `{ [channel]: [number, or null where blank, one per source row] }`. The sidecar is one of `ROW_INDEXED_SIDECARS`, so
// sort, insert, delete, Extract, split, facet and merge carry it with the rows (lib/rowSidecars.ts and row_sidecars.py),
// the column remap carries it with the column (lib/channelRemap.ts) and the save seal covers it (lib/maskCheck.ts).
// `columnProps[col].type = "complex"` marks the column; a file that holds one is written as version 11.
//
// THE NAME. The channel's label is `Re(Z)` for a column the user calls Z, so every reader that shows a label (the plot's
// legend row, axis title and tooltip, a fit result, the statistics footer, an export) says WHICH part it shows: the
// channel IS the real part. A plain "Z" for it would be a wrong statement. Z itself is `complexBase(label)`.
//
// MISSING. A cell is complete when its real part and its imaginary part are both numbers. If either is blank the whole
// cell is missing for every part: it is stored as NaN real and a blank imaginary part (so the readers that look at the
// real channel alone, plots, fits, statistics, leave it out), and `complexPart` returns NaN for it whichever part is
// asked. A missing-value code (lib/missingCodes.ts) applies to the cell: a code in either part masks the cell.
//
// PARTS: Re, Im, |Z|, and the phase in degrees (-180, 180] or radians (-pi, pi]; 0 + 0i has no phase (blank, not 0).

import type { DataStruct, Dataset } from "./types";

export const IMAG_KEY = "__quantized_imaginary";

export type ComplexPartName = "re" | "im" | "abs" | "deg" | "rad";

export const PART_NAMES: readonly ComplexPartName[] = ["re", "im", "abs", "deg", "rad"];

type Side = Record<string, (number | null)[]>;

/** The imaginary parts of channel `col`, one per source row (null = blank), or undefined when it has none. */
export function imagColumn(data: Pick<DataStruct, "metadata">, col: number): readonly (number | null)[] | undefined {
  const cells = (data.metadata?.[IMAG_KEY] as Record<string, unknown> | undefined)?.[col];
  return Array.isArray(cells) ? (cells as (number | null)[]) : undefined;
}

/** Is column `col` a complex column. */
export const isComplexColumn = (ds: Pick<Dataset, "columnProps">, col: number): boolean => ds.columnProps?.[col]?.type === "complex";

const finite = (v: unknown): v is number => typeof v === "number" && Number.isFinite(v);

/** The value of one part of one cell, NaN when the cell is missing (either part blank) or has no phase. */
export function partOf(re: number, im: number | null | undefined, part: ComplexPartName): number {
  if (!finite(re) || !finite(im)) return Number.NaN;
  if (part === "re") return re;
  if (part === "im") return im;
  if (part === "abs") return Math.hypot(re, im);
  if (re === 0 && im === 0) return Number.NaN; // 0 + 0i has no phase
  const rad = Math.atan2(im === 0 ? 0 : im, re); // -0 is +0: the negative real axis is +180, never -180
  return part === "rad" ? rad : (rad * 180) / Math.PI;
}

/** THE ONE READER of a part of a complex column: one number per row (NaN where the cell is missing). */
export function complexPart(data: Pick<DataStruct, "values" | "metadata">, col: number, part: ComplexPartName): number[] {
  const im = imagColumn(data, col);
  return data.values.map((row, r) => partOf(row[col], im?.[r], part));
}

/** The label of channel `col` of a complex column named `base`: the real part's own name. */
export const realLabel = (base: string): string => `Re(${base})`;

/** `Z` for the label `Re(Z)`; any other label is its own base. */
export function complexBase(label: string): string {
  const m = /^Re\((.*)\)$/s.exec(label);
  return m ? m[1] : label;
}

/** The name a part column carries (what the legend, axis title, tooltip, fit result and footer print). */
export function partLabel(base: string, part: ComplexPartName): string {
  return part === "re" ? realLabel(base) : part === "im" ? `Im(${base})` : part === "abs" ? `|${base}|` : `arg(${base}) (${part === "deg" ? "deg" : "rad"})`;
}

/** The unit of a part column given the complex column's unit: the phase is in degrees or radians, the rest keep the unit. */
export const partUnit = (unit: string, part: ComplexPartName): string => (part === "deg" ? "deg" : part === "rad" ? "rad" : unit);

// ---- Reading and showing a cell ---------------------------------------------------------------------------------

export type ComplexRead = { re: number; im: number } | null | { error: string };

const NUM = "(?:\\d+\\.?\\d*|\\.\\d+)(?:[eE][+-]?\\d+)?";
const BOTH = new RegExp(`^([+-]?\\s*${NUM})\\s*([+-])\\s*(${NUM})?\\s*[ij]$`);
const IMAG_ONLY = new RegExp(`^([+-]?)\\s*(${NUM})?\\s*[ij]$`);
const REAL_ONLY = new RegExp(`^[+-]?\\s*${NUM}$`);

/** Read `a + bi`. Accepted: "3", "3+4i", "3 - 4j", "4i", "-i", "1e3+2e-1i" (i or j; the imaginary unit alone is 1; the
 *  Unicode minus is accepted). Blank is a blank cell (null). A real number alone is `a + 0i`. Anything else is an error
 *  that names the form. */
export function readComplex(raw: string): ComplexRead {
  const text = raw.trim().replace(/−/g, "-");
  if (text === "") return null;
  const both = BOTH.exec(text);
  if (both) {
    const im = Number(both[3] ?? "1");
    return { re: Number(both[1].replace(/\s+/g, "")), im: both[2] === "-" ? -im : im };
  }
  const only = IMAG_ONLY.exec(text);
  if (only) {
    const im = Number(only[2] ?? "1");
    return { re: 0, im: only[1] === "-" ? -im : im };
  }
  if (REAL_ONLY.test(text)) return { re: Number(text.replace(/\s+/g, "")), im: 0 };
  return { error: `"${raw.trim()}" is not a complex number (write a+bi, for example 3-4i or 1e3+2i)` };
}

/** A cell as text: "a + bi" through `fmt` for each number, or "" for a missing cell. `fmt` defaults to full precision. */
export function formatComplex(re: number, im: number | null | undefined, fmt: (v: number) => string = String): string {
  if (!finite(re) || !finite(im)) return "";
  return `${fmt(re)} ${im < 0 || Object.is(im, -0) ? "-" : "+"} ${fmt(Math.abs(im))}i`;
}

// ---- Writing ------------------------------------------------------------------------------------------------------

/** One cell to write: `re` NaN with `im` null is a blank cell. */
export interface ComplexEdit {
  row: number;
  col: number;
  re: number;
  im: number | null;
}

/** `data` with `edits` written: the real part in the channel and the imaginary part in the sidecar. A cell with either
 *  part blank is stored as missing in both. Cells outside the sheet are skipped. The same object when nothing changes. */
export function withComplexCells(data: DataStruct, edits: readonly ComplexEdit[]): DataStruct {
  const side: Side = { ...(data.metadata?.[IMAG_KEY] as Side | undefined) };
  const own = new Set<number>();
  const values = data.values.slice();
  const copied = new Set<number>();
  let changed = false;
  for (const { row, col, re, im } of edits) {
    if (!Number.isInteger(row) || row < 0 || row >= values.length || !Number.isInteger(col) || col < 0 || col >= data.labels.length) continue;
    const whole = finite(re) && finite(im);
    const nextRe = whole ? re : Number.NaN;
    const nextIm = whole ? im : null;
    const column = own.has(col) ? side[col] : [...(side[col] ?? [])];
    if (!own.has(col)) {
      own.add(col);
      side[col] = column;
    }
    while (column.length <= row) column.push(null);
    if (Object.is(values[row][col], nextRe) && column[row] === nextIm) continue;
    if (!copied.has(row)) {
      values[row] = values[row].slice();
      copied.add(row);
    }
    values[row][col] = nextRe;
    column[row] = nextIm;
    changed = true;
  }
  if (!changed) return data;
  return { ...data, values, metadata: { ...data.metadata, [IMAG_KEY]: side } };
}

/** `data` without the imaginary parts of channel `col` (the column stops being complex). */
export function withoutImag(data: DataStruct, col: number): DataStruct {
  const side = data.metadata?.[IMAG_KEY] as Side | undefined;
  if (!side || !(col in side)) return data;
  const { [col]: _gone, ...rest } = side;
  const { [IMAG_KEY]: _old, ...meta } = data.metadata;
  return { ...data, metadata: Object.keys(rest).length ? { ...meta, [IMAG_KEY]: rest } : meta };
}

/** The grid's reader of a complex cell as text: "a + bi" through the column's own number format, or at full precision (`full`,
 *  what the editor and Copy start from). Undefined for a column that is not complex, and for a missing cell. */
export function complexCellText(
  data: Pick<DataStruct, "values" | "metadata">,
  props: Dataset["columnProps"],
  fmtOf: (col: number) => (v: number, row?: number) => string,
): (col: number, row: number, full?: boolean) => string | undefined {
  return (col, row, full) => {
    if (props?.[col]?.type !== "complex") return undefined;
    const text = formatComplex(data.values[row]?.[col] ?? Number.NaN, imagColumn(data, col)?.[row], full ? String : (v) => fmtOf(col)(v, row));
    return text === "" ? undefined : text; // a missing cell draws as every blank or masked cell does, and the editor opens empty
  };
}

/** The complex half of a cell edit or paste, applied after the real numbers were written: an edit with `text` writes that
 *  `a+bi` (the cell is blank when it is empty); a plain number keeps the cell's imaginary part (0 when it had none); a
 *  blank real part blanks the whole cell. The text was read by the editor or the paste, so an unreadable one is ignored here. */
export function withEditComplex(data: DataStruct, edits: readonly { row: number; col: number; text?: string }[]): DataStruct {
  const out: ComplexEdit[] = [];
  for (const { row, col, text } of edits) {
    if (col < 0) continue;
    const z = text === undefined ? undefined : readComplex(text);
    if (z && "error" in z) continue;
    if (z === null) out.push({ row, col, re: Number.NaN, im: null });
    else if (z) out.push({ row, col, re: z.re, im: z.im });
    else {
      const re = data.values[row]?.[col] ?? Number.NaN;
      out.push({ row, col, re, im: Number.isFinite(re) ? (imagColumn(data, col)?.[row] ?? 0) : null });
    }
  }
  return withComplexCells(data, out);
}

/** `d` with `type: "complex"` on every channel that has an imaginary sidecar (a re-import that changed the shape resets the column
 *  props but not the data); the same object when each already has it. */
export function withComplexTypes<T extends { data: Pick<DataStruct, "metadata" | "labels">; columnProps?: Dataset["columnProps"] }>(d: T): T {
  const side = d.data.metadata?.[IMAG_KEY] as Record<string, unknown> | undefined;
  if (!side) return d;
  const missing = Object.keys(side).map(Number).filter((c) => c >= 0 && c < d.data.labels.length && d.columnProps?.[c]?.type !== "complex");
  if (missing.length === 0) return d;
  const props = { ...d.columnProps };
  for (const c of missing) props[c] = { ...props[c], type: "complex" };
  return { ...d, columnProps: props };
}
