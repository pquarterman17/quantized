// Combine, Split and the part columns of a complex column (W23). Lazy: the column menu loads it. Each is ONE undo step.
//   Combine: two real columns Z' and Z'' become the complex column Re(Z) (the first column's channel; the second goes).
//   Split:   a complex column becomes two real columns, `Z (re)` and `Z (im)`.
//   Part:    a real column that holds Im, |Z| or the phase of a complex column, named for what it shows (Im(Z), |Z|,
//            arg(Z) (deg)), so the legend, axis title, tooltip, fit result and footer of a plot of it say which part.
//            It follows its complex column: the sweep (store/missingSweep.ts) refreshes it when the data change.

import { categoricalLevels } from "../lib/categorical";
import { patchColumnProps } from "../lib/columnProps";
import { complexBase, complexPart, imagColumn, isComplexColumn, partLabel, partUnit, realLabel, type ComplexPartName, withComplexCells, withoutImag } from "../lib/complexColumn";
import { complexFromOrigin } from "../lib/complexImport";
import { deleteColumnEdit, insertColumnEdit } from "../lib/worksheetColumnOps";
import { editRefusalNotice, isRederived } from "../lib/rederived";
import { PROTECTED_NOTICE } from "../lib/sheetProtection";
import type { Dataset } from "../lib/types";
import "./missingSweep"; // registers the gate's sweep, which keeps a part column current
import { resolvePendingEdit } from "./pendingEdit";
import { commitSteps, withColumnEdit } from "./worksheetColumns";
import { useApp } from "./useApp";

const get = useApp.getState;
const baseOf = (d: Dataset) => d.data.labels.length - (d.formulas?.length ?? 0);

function refusal(ds: Dataset, cols: readonly number[]): string | null {
  if (ds.protectedSheet) return PROTECTED_NOTICE;
  if (isRederived(ds)) return editRefusalNotice(ds);
  const base = baseOf(ds);
  for (const c of cols) {
    if (c < 0) return "the X column cannot be complex";
    if (c >= base) return "a computed column follows its formula";
    if (categoricalLevels(ds.data, c)) return `"${ds.data.labels[c]}" is a category column`;
  }
  return null;
}

/** How many rows of columns `re` and `im` have one part blank and the other a number (they would become blank cells). */
export function halfBlankRows(ds: Dataset, re: number, im: number): number {
  return ds.data.values.reduce((n, row) => n + (Number.isFinite(row[re]) !== Number.isFinite(row[im]) ? 1 : 0), 0);
}

/** Make columns `re` and `im` of `id` one complex column. Returns false (with a status) when refused. */
export function combineComplex(id: string, re: number, im: number): boolean {
  const ds = get().datasets.find((d) => d.id === id);
  if (!ds) return false;
  const why = re === im ? "pick two different columns" : refusal(ds, [re, im]) ?? (isComplexColumn(ds, re) || isComplexColumn(ds, im) ? "a column is complex already" : null);
  if (why) {
    get().setStatus(`not combined: ${why}`, "danger");
    return false;
  }
  const base = baseOf(ds);
  const name = ds.data.labels[re];
  commitSteps(id, "combine as complex", [
    (d) => {
      const edits = d.data.values.map((row, r) => ({ row: r, col: re, re: row[re], im: Number.isFinite(row[im]) ? row[im] : null }));
      const data = { ...withComplexCells(d.data, edits), labels: d.data.labels.map((l, k) => (k === re ? realLabel(name) : l)) };
      const edit = deleteColumnEdit(base, im);
      return [withColumnEdit({ ...d, data, columnProps: patchColumnProps(d.columnProps, re, { type: "complex" }) }, edit), edit.shift];
    },
  ]);
  get().setStatus(`"${ds.data.labels[re]}" and "${ds.data.labels[im]}" are now the complex column ${realLabel(name)} (Undo splits them again)`);
  return true;
}

/** Make complex column `col` two real columns `Z (re)` and `Z (im)`. */
export function splitComplex(id: string, col: number): boolean {
  const ds = get().datasets.find((d) => d.id === id);
  if (!ds || !isComplexColumn(ds, col)) return false;
  const why = refusal(ds, [col]);
  if (why) {
    get().setStatus(`not split: ${why}`, "danger");
    return false;
  }
  const base = complexBase(ds.data.labels[col]);
  const edit = insertColumnEdit(baseOf(ds), col + 1);
  commitSteps(id, "split complex column", [
    (d) => {
      const im = imagColumn(d.data, col) ?? [];
      const plain = withoutImag({ ...d.data, labels: d.data.labels.map((l, k) => (k === col ? `${base} (re)` : l)) }, col);
      const next = withColumnEdit({ ...d, data: plain, columnProps: patchColumnProps(d.columnProps, col, { type: undefined }) }, edit, `${base} (im)`);
      const values = next.data.values.map((row, r) => {
        const out = row.slice();
        out[col + 1] = typeof im[r] === "number" && Number.isFinite(row[col]) ? (im[r] as number) : Number.NaN;
        return out;
      });
      const units = next.data.units.map((u, k) => (k === col + 1 ? (d.data.units[col] ?? "") : u));
      return [{ ...next, data: { ...next.data, values, units } }, edit.shift];
    },
  ]);
  get().setStatus(`"${base}" is now two real columns, "${base} (re)" and "${base} (im)" (Undo makes it complex again)`);
  return true;
}

/** The channel of the part column of `col` showing `part`, made if it does not exist yet. Returns null when refused.
 *  `re` is the column itself (it is already named Re(Z)). */
export function ensurePartColumn(id: string, col: number, part: ComplexPartName): number | null {
  let ds = get().datasets.find((d) => d.id === id);
  if (!ds || !isComplexColumn(ds, col)) return null;
  if (part === "re") return col;
  const base = complexBase(ds.data.labels[col]);
  const have = ds.data.labels.indexOf(partLabel(base, part));
  if (have >= 0 && ds.columnProps?.[have]?.part?.of === base) return have;
  const why = refusal(ds, [col]);
  if (why) {
    get().setStatus(`no ${part} column: ${why}`, "danger");
    return null;
  }
  const at = baseOf(ds);
  const edit = insertColumnEdit(at, at);
  commitSteps(id, "add complex part column", [
    (d) => {
      const next = withColumnEdit(d, edit, partLabel(base, part));
      const column = complexPart(next.data, col, part);
      const values = next.data.values.map((row, r) => {
        const out = row.slice();
        out[at] = column[r];
        return out;
      });
      const units = next.data.units.map((u, k) => (k === at ? partUnit(d.data.units[col] ?? "", part) : u));
      return [{ ...next, data: { ...next.data, values, units }, columnProps: patchColumnProps(next.columnProps, at, { part: { of: base, part } }) }, edit.shift];
    },
  ]);
  ds = get().datasets.find((d) => d.id === id);
  return ds ? ds.data.labels.indexOf(partLabel(base, part)) : null;
}

/** The complex columns of an Origin book (`metadata.origin_complex_imaginary`, lib/complexImport.ts) made complex columns of
 *  this app. Quiet like the import itself: no undo step (nothing the user did), and the status line says what it made and
 *  anything it could not keep. Waits for a lazy book's data. Returns whether anything was converted. */
export function convertOriginComplex(id: string): boolean {
  const ds = get().datasets.find((d) => d.id === id);
  if (!ds || !ds.data.metadata?.["origin_complex_imaginary"]) return false;
  if (resolvePendingEdit(get, ds, "reading complex columns", () => void convertOriginComplex(id))) return false; // a lazy book: once its data have landed
  const r = complexFromOrigin(ds);
  if (!r) return false;
  useApp.setState((s) => ({ datasets: s.datasets.map((d) => (d.id === id ? { ...d, data: r.ds.data, columnProps: r.ds.columnProps } : d)) }));
  const kept = r.maskedReal ? `; ${r.maskedReal} real number${r.maskedReal === 1 ? "" : "s"} without an imaginary partner ${r.maskedReal === 1 ? "is" : "are"} masked, not lost` : "";
  const lost = r.droppedImaginary ? `; ${r.droppedImaginary} imaginary number${r.droppedImaginary === 1 ? "" : "s"} without a real part ${r.droppedImaginary === 1 ? "was" : "were"} not kept` : "";
  get().setStatus(`${r.columns} complex column${r.columns === 1 ? "" : "s"} of "${ds.name}" ${r.columns === 1 ? "is" : "are"} now complex (the real part is named Re(...))${kept}${lost}`, lost ? "warn" : "ok");
  return true;
}
