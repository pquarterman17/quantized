// The questions of the matrix actions (plan item 58), asked with the shared parameter dialog. LAZY (the worksheet menu and the Map tab's
// matrix menu reach it through `import()`). A refusal is shown IN the dialog and the answers stay: the dialog is asked again with
// the reason as its message, so a wrong header or a repeated value costs one edit, not a new selection.

import { buildGrid, readGrid, withLimits, resized, type AcrossSpec, type DownSpec, type MatrixSpec } from "../lib/matrixBuild";
import { blockSourceOf } from "../lib/matrixBlockSource";
import type { ParamField, ParamValues } from "../lib/params";
import type { Dataset } from "../lib/types";
import { mapFromRange, setLimits, setSize, xyzToMatrix } from "./matrixActions";
import { sheetRefusal } from "./sheetActions";
import { useApp } from "./useApp";
import { askParams } from "./paramDialog";

/** Ask until `run` accepts (returns null) or the user cancels; `run` returns the reason it refuses. */
async function askUntil(title: string, fields: ParamField[], confirmLabel: string, message: string | undefined, run: (v: ParamValues) => string | null): Promise<void> {
  let current = fields;
  let note = message;
  for (;;) {
    const v = await askParams(title, current, { confirmLabel, ...(note ? { message: note } : {}) });
    if (!v) return;
    const why = run(v);
    if (why === null) return;
    current = current.map((f) => ({ ...f, default: v[f.key] ?? f.default }));
    note = why;
  }
}

const ACROSS_LABELS: Record<string, string> = {
  name: "the column names (long names)",
  units: "the column units",
  comment: "the column comments",
  firstRow: "the first row of the block",
  range: "a range from .. to",
  index: "1, 2, 3 … (the column number)",
};
const DOWN_LABELS: Record<string, string> = { column: "a column of the worksheet", range: "a range from .. to", index: "1, 2, 3 … (the row number)" };

/** The spec the dialog's answers describe. Pure: it is the dialog's whole reading of its fields. */
export function specFromAnswers(v: ParamValues, rows: readonly number[], cols: readonly number[]): MatrixSpec {
  const a = String(v.across);
  const across: AcrossSpec =
    a === "name" || a === "units" || a === "comment" ? { kind: "label", field: a }
    : a === "firstRow" ? { kind: "firstRow" }
    : a === "range" ? { kind: "range", from: Number(v.acrossFrom), to: Number(v.acrossTo) }
    : { kind: "index" };
  const d = String(v.down);
  const down: DownSpec = d === "column" ? { kind: "column", col: Number(v.downCol) } : d === "range" ? { kind: "range", from: Number(v.downFrom), to: Number(v.downTo) } : { kind: "index" };
  return { cols, rows, across, down, transposed: v.transposed === true };
}

/** Sensible first answers: names across when they are all numbers, else the first row; the X column down when it can be an axis. */
function defaultAnswers(ds: Dataset, rows: readonly number[], cols: readonly number[]): ParamValues {
  const src = blockSourceOf(ds);
  const tryAcross = (kind: string): boolean => buildGrid(src, specFromAnswers({ across: kind, down: "index", downCol: -1, acrossFrom: 0, acrossTo: 1, downFrom: 0, downTo: 1 }, rows, cols)).ok;
  const across = tryAcross("name") ? "name" : rows.length > 1 && tryAcross("firstRow") ? "firstRow" : "index";
  const downCol = !cols.includes(-1) && buildGrid(src, specFromAnswers({ across, down: "column", downCol: -1, acrossFrom: 0, acrossTo: 1, downFrom: 0, downTo: 1 }, rows, cols)).ok;
  return { across, down: downCol ? "column" : "index", downCol: -1, acrossFrom: 0, acrossTo: Math.max(cols.length - 1, 1), downFrom: 0, downTo: Math.max(rows.length - 1, 1) };
}

/** Worksheet > selected block > Map from this range…: how the block's X and Y are read, transposed or not. */
export async function mapFromRangeAsking(datasetId: string, rows: readonly number[], cols: readonly number[]): Promise<void> {
  const s = useApp.getState();
  const ds = s.datasets.find((d) => d.id === datasetId);
  if (!ds) return;
  if (ds.pending) return s.setStatus(`Map from this range: “${ds.name}” is still loading; try again in a moment`, "danger");
  const r = [...new Set(rows)].sort((a, b) => a - b);
  const c = [...new Set(cols)].sort((a, b) => a - b);
  const src = blockSourceOf(ds);
  const choices = [-1, ...ds.data.labels.map((_l, i) => i)];
  const dflt = defaultAnswers(ds, r, c);
  // the matrices a new one can join (one per book): the matrix on screen first
  const seen = new Set<string>();
  const books = [...s.datasets].sort((a, b) => Number(b.id === s.activeId) - Number(a.id === s.activeId)).filter((d) => {
    const m = d.data.metadata;
    if (d.id === ds.id || m["map_grid"] !== "native" || m["picture"] !== undefined || !Array.isArray(m["map_shape"]) || sheetRefusal(d) !== null) return false;
    if (d.workbookId) { if (seen.has(d.workbookId)) return false; seen.add(d.workbookId); }
    return true;
  }).slice(0, 12);
  const fields: ParamField[] = [
    { key: "across", label: "X across the columns from", type: "select", default: dflt.across!, options: Object.keys(ACROSS_LABELS), optionLabels: ACROSS_LABELS },
    { key: "acrossFrom", label: "X from", type: "number", default: dflt.acrossFrom!, showIf: { key: "across", is: ["range"] } },
    { key: "acrossTo", label: "X to", type: "number", default: dflt.acrossTo!, showIf: { key: "across", is: ["range"] } },
    { key: "down", label: "Y down the rows from", type: "select", default: dflt.down!, options: Object.keys(DOWN_LABELS), optionLabels: DOWN_LABELS },
    {
      key: "downCol", label: "Y column", type: "select", default: String(dflt.downCol), options: choices.map(String),
      optionLabels: Object.fromEntries(choices.map((i) => [String(i), src.colName(i)])), showIf: { key: "down", is: ["column"] },
    },
    { key: "downFrom", label: "Y from", type: "number", default: dflt.downFrom!, showIf: { key: "down", is: ["range"] } },
    { key: "downTo", label: "Y to", type: "number", default: dflt.downTo!, showIf: { key: "down", is: ["range"] } },
    { key: "transposed", label: "Transposed (the rows become the matrix's columns)", type: "boolean", default: false },
    ...(books.length ? [{
      key: "into", label: "Put the matrix in", type: "select" as const, default: "own", options: ["own", ...books.map((b) => b.id)],
      optionLabels: { own: "a book of its own", ...Object.fromEntries(books.map((b) => [b.id, `the book of “${b.name}” (a new sheet)`])) },
    }] : []),
  ];
  // The live line under the fields: what the block gives, or why it cannot.
  fields[fields.length - 1] = {
    ...fields[fields.length - 1]!,
    preview: (v) => {
      const built = buildGrid(src, specFromAnswers({ ...v, downCol: Number(v.downCol) }, r, c));
      return built.ok ? `${built.grid.x.length} columns by ${built.grid.y.length} rows; X ${built.grid.x[0]} … ${built.grid.x[built.grid.x.length - 1]}, Y ${built.grid.y[0]} … ${built.grid.y[built.grid.y.length - 1]}` : `Not possible: ${built.reason}`;
    },
  };
  const skipped = r.length > 0 ? r[r.length - 1]! - r[0]! + 1 - r.length : 0;
  const note = skipped > 0 ? `${skipped.toLocaleString()} worksheet row${skipped === 1 ? "" : "s"} between the first and last selected row ${skipped === 1 ? "is" : "are"} hidden, filtered or not selected: ${skipped === 1 ? "it is" : "they are"} not part of the matrix.` : undefined;
  await askUntil(`Map from this range (${r.length.toLocaleString()} rows by ${c.length.toLocaleString()} columns)`, fields, "Make matrix", note, (v) => {
    const spec = specFromAnswers({ ...v, downCol: Number(v.downCol) }, r, c);
    const built = buildGrid(src, spec);
    if (!built.ok) return built.reason;
    return mapFromRange({ datasetId, rows: r, cols: c, across: spec.across, down: spec.down, transposed: spec.transposed, ...(typeof v.into === "string" && v.into !== "own" ? { intoBookOf: v.into } : {}) }) === false ? useApp.getState().status : null;
  });
}

/** Worksheet > XYZ columns to a matrix…: three columns, every distinct X a column and every distinct Y a row. */
export async function xyzToMatrixAsking(datasetId: string): Promise<void> {
  const ds = useApp.getState().datasets.find((d) => d.id === datasetId);
  if (!ds) return;
  const src = blockSourceOf(ds);
  const choices = [-1, ...ds.data.labels.map((_l, i) => i)];
  const opt = { options: choices.map(String), optionLabels: Object.fromEntries(choices.map((i) => [String(i), src.colName(i)])) };
  const pick = (i: number): string => String(choices[Math.min(i, choices.length - 1)]);
  const fields: ParamField[] = [
    { key: "x", label: "X column", type: "select", default: pick(0), ...opt },
    { key: "y", label: "Y column", type: "select", default: pick(1), ...opt },
    { key: "z", label: "Z column", type: "select", default: pick(2), ...opt },
  ];
  await askUntil("XYZ columns to a matrix", fields, "Make matrix", "Every distinct X value becomes a column and every distinct Y value a row; a combination no row holds stays missing.", (v) =>
    xyzToMatrix(datasetId, Number(v.x), Number(v.y), Number(v.z)) === false ? useApp.getState().status : null,
  );
}

/** Matrix > Set X and Y…: the first and last value of each axis, equal spacing between. */
export async function setLimitsAsking(datasetId: string): Promise<void> {
  const ds = useApp.getState().datasets.find((d) => d.id === datasetId);
  const g = ds ? readGrid(ds.data) : null;
  if (!ds || !g) return useApp.getState().setStatus("Set X and Y: this dataset is not a matrix", "danger");
  const last = <T,>(a: readonly T[]): T => a[a.length - 1]!;
  const fields: ParamField[] = [
    { key: "x0", label: "X first", type: "number", default: g.x[0]! },
    { key: "x1", label: "X last", type: "number", default: last(g.x) },
    { key: "y0", label: "Y first", type: "number", default: g.y[0]! },
    { key: "y1", label: "Y last", type: "number", default: last(g.y) },
  ];
  await askUntil(`Set X and Y (${g.x.length} columns by ${g.y.length} rows)`, fields, "Set", "The cells do not move: the axes are spaced evenly between the first and last values. Last before first reverses an axis.", (v) => {
    const xr: [number, number] = [Number(v.x0), Number(v.x1)];
    const yr: [number, number] = [Number(v.y0), Number(v.y1)];
    const ok = withLimits(g, xr, yr);
    return ok.ok ? (setLimits(datasetId, xr, yr) ? null : useApp.getState().status) : ok.reason;
  });
}

/** Matrix > Set size…: crop or pad. */
export async function setSizeAsking(datasetId: string): Promise<void> {
  const ds = useApp.getState().datasets.find((d) => d.id === datasetId);
  const g = ds ? readGrid(ds.data) : null;
  if (!ds || !g) return useApp.getState().setStatus("Set size: this dataset is not a matrix", "danger");
  const fields: ParamField[] = [
    { key: "nx", label: "Columns", type: "number", default: g.x.length },
    { key: "ny", label: "Rows", type: "number", default: g.y.length },
  ];
  await askUntil("Set size", fields, "Set", "Fewer drops the last columns or rows. More adds missing cells; the axes go on with their last step.", (v) => {
    const ok = resized(g, Number(v.nx), Number(v.ny));
    return ok.ok ? (setSize(datasetId, Number(v.nx), Number(v.ny)) ? null : useApp.getState().status) : ok.reason;
  });
}

// The Map tab's matrix menu loads this one module for everything (one chunk, not two).
export { convertToBlock, convertToXyz, updateFromWorksheet } from "./matrixActions";
