// The actions behind a cell formula (lib/cellFormulaRefs.ts): typed `=...` in a data cell, copied or filled with the cell.
// Lazy, loaded with the worksheet's dialogs. Each is ONE undo step and refuses with a reason and no change. The marker
// `Dataset.colFormulas = {}` is kept while any cell formula exists: the eager recalculation gates on it, so every write
// path that already recalculates a kept column formula recalculates the cells too (lib/cellFormulaRun.ts evaluates).

import { isCategoricalChannel } from "../lib/categorical";
import type { CellFormulas } from "../lib/cellFormulaRefs";
import { columnTimeKind } from "../lib/columnKind";
import { formulaExtension, loadFormulaExtension } from "../lib/formulaExt";
import { editRefusalNotice, isRederived } from "../lib/rederived";
import { CELL_FORMULAS_KEY } from "../lib/rowSidecars";
import { protectionRefusal } from "../lib/sheetProtection";
import type { Dataset } from "../lib/types";
import { recompute } from "./recompute";
import { toast } from "./toasts";
import { useApp } from "./useApp";

const MAX_CELL_FORMULAS = 100000;
/** The formula at a cell of a sidecar, or undefined. */
const formulaAt = (cf: CellFormulas | undefined, row: number, col: number): string | undefined => cf?.[String(col)]?.[String(row)];

export type CellFormulaResult = { ok: true } | { ok: false; error: string };

const get = useApp.getState;
const baseCountOf = (d: Dataset): number => d.data.labels.length - (d.formulas?.length ?? 0);

/** The formulas of `d`'s sidecar. */
export const cellFormulasOf = (d: Dataset): CellFormulas | undefined => d.data.metadata?.[CELL_FORMULAS_KEY] as CellFormulas | undefined;

/** Why cell (`row`, `col`) of `ds` cannot hold a formula, or null. Each kind of column that cannot says so. */
export function cellFormulaRefusal(ds: Dataset, row: number, col: number): string | null {
  if (ds.pending != null) return "The full data of this book is still loading; try again when it has loaded.";
  if (isRederived(ds)) return editRefusalNotice(ds);
  const locked = protectionRefusal(ds);
  if (locked) return locked;
  if (col < 0) return "The X column holds values; put the formula in a data column.";
  if (col >= baseCountOf(ds)) return "This is a computed column: its formula is already kept and always recalculates.";
  if (row < 0 || row >= ds.data.time.length) return "That cell is outside the sheet.";
  if (isCategoricalChannel(ds.data, col)) return "A categorical column holds level codes; a formula cannot write one.";
  const type = ds.columnProps?.[col]?.type;
  if (type === "text" || type === "mixed") return "A Text column cannot hold a formula.";
  if (type === "complex") return "A Complex column holds a real and an imaginary part: type the number as \"a + bi\", or calculate the parts in new columns.";
  if (columnTimeKind(ds, col)) return "A date or time column cannot hold a cell formula: type the date, or calculate the column from a formula (Set Column Values).";
  const imag = ds.data.metadata?.["origin_complex_imaginary"] as Record<string, unknown> | undefined;
  if (imag && imag[ds.data.labels[col]] !== undefined) return "This is the real part of a complex column: a cell formula cannot write one half.";
  if (ds.colFormulas?.[col] && ds.colFormulas[col].mode !== "never") return `"${ds.data.labels[col]}" is calculated from a column formula: remove it (the header menu) or set it to never first.`;
  return null;
}

/** Why `text` (the formula as typed, with its `=`) cannot be the formula of cell (`row`, `col`) of `ds`, or null: its syntax, its names, a worksheet it reads, a cycle. */
function formulaRefusal(ext: NonNullable<ReturnType<typeof formulaExtension>>, ds: Dataset, cf: CellFormulas, row: number, col: number, text: string): string | null {
  const bad = ext.cells.problem(text);
  if (bad) return bad.replace(/^#[A-Z/0]+:?\s*/, "");
  const datasets = get().datasets;
  for (const r of ext.cells.refs(text)) {
    if (r.sheet !== undefined && datasets.filter((d) => d.name === r.sheet).length > 1) return `More than one worksheet is named "${r.sheet}", so a reference to it is ambiguous. Rename one of them first.`;
    if (r.sheet !== undefined && r.sheet !== ds.name && !datasets.some((d) => d.name === r.sheet)) return `There is no worksheet named "${r.sheet}" in this project.`;
    if (r.col >= 0 && r.sheet === undefined && r.col >= baseCountOf(ds)) return `Column ${r.text.replace(/[^A-Za-z]/g, "")} is a computed column or does not exist; a cell formula reads data columns.`;
  }
  const inner = ext.cells.cycleReason(ds, cf, row, col);
  if (inner) return inner;
  // A cycle across worksheets: a sheet this one reads reads this one back (cell formulas only; sheet() columns are checked by their own action).
  const reads = new Map(datasets.map((d) => [d.name, ext.cellSheetsRead(d.id === ds.id ? { ...ds, data: { ...ds.data, metadata: { ...ds.data.metadata, [CELL_FORMULAS_KEY]: cf } } } : d)]));
  const seen = new Set<string>();
  const walk = (name: string, path: string[]): string[] | null => {
    if (name === ds.name) return [...path, name];
    if (seen.has(name)) return null;
    seen.add(name);
    for (const next of reads.get(name) ?? []) {
      const hit = walk(next, [...path, name]);
      if (hit) return hit;
    }
    return null;
  };
  for (const first of reads.get(ds.name) ?? []) {
    const hit = walk(first, [ds.name]);
    if (hit) return `This would create a circular dependency: ${hit.join(" → ")}.`;
  }
  return null;
}

/** `d` with `cf` as its cell formulas and the marker that makes the eager recalculation reach them. */
export function withFormulas(d: Dataset, cf: CellFormulas | undefined): Dataset {
  const { [CELL_FORMULAS_KEY]: _old, ...rest } = d.data.metadata;
  const metadata = cf ? { ...rest, [CELL_FORMULAS_KEY]: cf } : rest;
  const hasColumn = d.colFormulas && Object.keys(d.colFormulas).length > 0;
  return { ...d, data: { ...d.data, metadata }, colFormulas: cf || hasColumn ? (d.colFormulas ?? {}) : undefined };
}

const commit = (id: string, label: string | null, edit: (d: Dataset) => Dataset): void => {
  if (label !== null) get().recordHistory(label); // null: the caller's own step (a paste) already holds the undo entry
  useApp.setState((s) => ({ datasets: s.datasets.map((d) => (d.id === id ? recompute(edit(d)) : d)) }));
  get().touchDataset(id);
};

/** Make `raw` (typed as `=...`) the formula of cell (`row`, `col`), evaluating it now. */
export async function setCellFormula(id: string, row: number, col: number, raw: string): Promise<CellFormulaResult> {
  const ds = get().datasets.find((d) => d.id === id);
  if (!ds) return { ok: false, error: "that worksheet is no longer open" };
  const refused = cellFormulaRefusal(ds, row, col);
  if (refused) return { ok: false, error: refused };
  const text = "=" + raw.trim().replace(/^=\s*/, "");
  if (text.length < 2) return { ok: false, error: "type a formula after the =" };
  if (text.length > 4000) return { ok: false, error: "a formula holds at most 4,000 characters" };
  const ext = formulaExtension() ?? (await loadFormulaExtension().then(() => formulaExtension()).catch(() => null));
  if (!ext) return { ok: false, error: "the formula module did not load; try again" };
  const typed = ext.cells.typed(text);
  if (typed) return { ok: false, error: typed };
  const before = cellFormulasOf(ds);
  if (!formulaAt(before, row, col) && ext.cells.count(before) >= MAX_CELL_FORMULAS) return { ok: false, error: `a worksheet holds at most ${MAX_CELL_FORMULAS.toLocaleString()} cell formulas` };
  const cf = ext.cells.put(before, [{ row, col, text }]);
  const why = formulaRefusal(ext, ds, cf ?? {}, row, col, formulaAt(cf, row, col) ?? text);
  if (why) return { ok: false, error: why };
  commit(id, "cell formula", (d) => withFormulas(d, cf));
  return { ok: true };
}

/** `setCellFormula` for the cell editor: a refusal says why in the status line and a toast, and nothing is written. */
export async function typeCellFormula(id: string, row: number, col: number, raw: string): Promise<void> {
  const r = await setCellFormula(id, row, col, raw);
  if (r.ok) return;
  get().setStatus(`formula not saved: ${r.error}`, "danger");
  toast(`Formula not saved: ${r.error}`, "danger");
}

/** Pasting or filling copies of cell formulas: `moves` are (source formula text, target cell) pairs; a source cell without a formula clears the target's. All or nothing. */
export function putFormulas(id: string, label: string, moves: readonly { text: string | null; row: number; col: number }[], ownStep = false): string | null {
  const ds = get().datasets.find((d) => d.id === id);
  const ext = formulaExtension();
  if (!ds || moves.length === 0) return null;
  if (!ext) return `${label}: the formula module has not loaded yet; try again`;
  const before = cellFormulasOf(ds);
  const sets = moves.filter((m) => m.text !== null);
  for (const m of sets) {
    const refused = cellFormulaRefusal(ds, m.row, m.col) ?? (label === "paste formulas" ? ext.cells.pasted(m.text!) : null);
    if (refused) return `${label}: ${refused}`;
  }
  const cf = ext.cells.put(before, moves.map((m) => ({ row: m.row, col: m.col, text: m.text })));
  if (cf === before) return null;
  if (ext.cells.count(cf) > MAX_CELL_FORMULAS) return `${label}: a worksheet holds at most ${MAX_CELL_FORMULAS.toLocaleString()} cell formulas`;
  for (const m of sets.slice(0, 50)) {
    const why = formulaRefusal(ext, ds, cf ?? {}, m.row, m.col, m.text!);
    if (why && /circular/.test(why)) return `${label}: ${why}`;
  }
  commit(id, ownStep ? null : label, (d) => withFormulas(d, cf));
  return null;
}

/** An in-app paste of a block copied from `clip`'s sheet: each pasted cell takes the formula of the cell it was copied from, relative references shifted by the distance moved and `$` parts kept (a CUT keeps its references unchanged: the cells moved, not copied); a source cell without a formula clears the target's. Runs after the paste's own cell edit, which holds the undo entry. */
export function pasteFormulas(
  id: string,
  clip: { metadata: Record<string, unknown> | undefined; rows: readonly number[]; cols: readonly number[]; cut?: boolean },
  edits: readonly { row: number; col: number }[],
  targets: readonly number[],
  anchorCol: number,
): void {
  const source = clip.metadata?.[CELL_FORMULAS_KEY] as CellFormulas | undefined;
  const ext = formulaExtension();
  if (!ext) return;
  const at = new Map(targets.map((r, i) => [r, i]));
  const moves: { text: string | null; row: number; col: number }[] = [];
  for (const e of edits) {
    const i = at.get(e.row);
    const j = e.col - anchorCol;
    if (i === undefined || j < 0 || j >= clip.cols.length) continue;
    const [sr, sc] = [clip.rows[i], clip.cols[j]];
    const t = formulaAt(source, sr, sc);
    moves.push({ text: t === undefined ? null : clip.cut ? t : ext.cells.shift(t, e.row - sr, e.col - sc), row: e.row, col: e.col });
  }
  const why = putFormulas(id, "paste formulas", moves, true);
  if (why) get().setStatus(why, "danger");
}

/** Calculate the cell formulas of a worksheet that arrived with a file (its errors are derived, never saved). No undo entry: nothing the user did. */
export function refreshCellFormulas(id: string): void {
  useApp.setState((s) => ({ datasets: s.datasets.map((d) => (d.id === id ? recompute(d) : d)) }));
}

/** Fill down or right: each target cell takes the formula of its source cell (relative references shifted, `$` kept); a source without a formula leaves the target a plain value. Runs after the fill's own cell edit, which holds the undo entry. */
export function fillFormulas(id: string, pairs: readonly { from: { row: number; col: number }; to: { row: number; col: number } }[]): void {
  const raw = cellFormulasOf(get().datasets.find((d) => d.id === id)!);
  const ext = formulaExtension();
  if (!raw || !ext) return;
  const moves = pairs.map(({ from, to }) => {
    const t = formulaAt(raw, from.row, from.col);
    return { text: t === undefined ? null : ext.cells.shift(t, to.row - from.row, to.col - from.col), row: to.row, col: to.col };
  });
  const why = putFormulas(id, "fill formulas", moves, true);
  if (why) get().setStatus(why, "danger");
}
