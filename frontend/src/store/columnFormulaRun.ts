// The actions behind a data column's kept formula (lib/columnFormulas.ts); lazy, loaded with the worksheet's dialogs.
// Every one is ONE undo step and refuses with a reason and no change. Evaluation is the formula extension's
// `calcColumns` (lib/columnFormulaRun.ts); the computed columns after the data columns are refreshed by `recompute`.

import { isCategoricalChannel } from "../lib/categorical";
import { COL_FORMULA_MODES, type ColFormulaMode } from "../lib/columnFormulas";
import { channelLetter, referencedColumns } from "../lib/formula";
import { formulaExtension, loadFormulaExtension } from "../lib/formulaExt";
import { recalcNodes, wouldCreateCycle } from "../lib/recalc";
import { editRefusalNotice, isRederived } from "../lib/rederived";
import { protectionRefusal } from "../lib/sheetProtection";
import type { Dataset } from "../lib/types";
import { recompute } from "./recompute";
import { useApp } from "./useApp";

export type KeptFormulaResult = { ok: true; message: string } | { ok: false; error: string };

const get = useApp.getState;
const baseCountOf = (d: Dataset): number => d.data.labels.length - (d.formulas?.length ?? 0);
const modeLabel = (m: ColFormulaMode): string => COL_FORMULA_MODES.find((x) => x.value === m)?.label.toLowerCase() ?? m;

/** Why a data column of `ds` cannot keep a formula, or null. */
export function keptFormulaRefusal(ds: Dataset, col: number): string | null {
  if (ds.pending != null) return "The full data of this book is still loading; try again when it has loaded.";
  if (isRederived(ds)) return editRefusalNotice(ds);
  const locked = protectionRefusal(ds);
  if (locked) return locked;
  if (col < 0) return "The X column holds values, not a formula.";
  if (col >= baseCountOf(ds)) return "This is a computed column: its formula is already kept and always recalculates.";
  if (isCategoricalChannel(ds.data, col)) return "A categorical column holds level codes; write the formula to a new column instead.";
  const type = ds.columnProps?.[col]?.type;
  if (type === "text" || type === "mixed") return "A Text column cannot hold a formula.";
  return null;
}

function commit(id: string, label: string, edit: (d: Dataset) => Dataset): void {
  get().recordHistory(label);
  useApp.setState((s) => ({ datasets: s.datasets.map((d) => (d.id === id ? recompute(edit(d)) : d)) }));
  get().touchDataset(id); // plots, fits and statistics that read the column follow it
}

const without = (d: Dataset, cols: readonly number[]): Dataset => {
  const rest = Object.fromEntries(Object.entries(d.colFormulas ?? {}).filter(([k]) => !cols.includes(Number(k))));
  const formulaErrors = d.formulaErrors && Object.fromEntries(Object.entries(d.formulaErrors).filter(([k]) => !cols.some((c) => d.data.labels[c] === k)));
  return { ...d, colFormulas: Object.keys(rest).length ? rest : undefined, formulaErrors: formulaErrors && Object.keys(formulaErrors).length ? formulaErrors : undefined };
};

/** Keep `expr` as data column `col`'s formula with recalculation `mode`, evaluating it now. A formula that does not
 *  compile or evaluate, reads another worksheet, or would close a cycle is refused. */
export async function setColumnFormula(id: string, col: number, rawExpr: string, mode: ColFormulaMode): Promise<KeptFormulaResult> {
  const ds = get().datasets.find((d) => d.id === id);
  if (!ds) return { ok: false, error: "that worksheet is no longer open" };
  const refusal = keptFormulaRefusal(ds, col);
  if (refusal) return { ok: false, error: refusal };
  const ext = formulaExtension() ?? (await loadFormulaExtension().then(() => formulaExtension()).catch(() => null));
  if (!ext) return { ok: false, error: "the formula module did not load; try again" };
  let expr: string;
  try {
    expr = ext.resolveColumnNames(rawExpr.trim(), ds.data.labels); // col("Name") is kept as the column's letter
  } catch (e) {
    return { ok: false, error: e instanceof Error ? e.message : String(e) };
  }
  if (!expr) return { ok: false, error: "type a formula" };
  const linked = ext.linkSheets(expr, get().datasets, id);
  if ("error" in linked) return { ok: false, error: linked.error };
  if (linked.sheets?.length || linked.ranges?.length) return { ok: false, error: "A kept formula on a data column reads this worksheet only; use a new column for sheet() or rng()." };
  const target = channelLetter(col);
  for (const dep of referencedColumns(expr).letters) {
    const why = wouldCreateCycle(get().datasets, { from: recalcNodes.column(id, dep), to: recalcNodes.column(id, target) });
    if (why) return { ok: false, error: why };
  }
  const trial = ext.calcColumns({ ...ds, colFormulas: { ...ds.colFormulas, [col]: { expr, mode } } }, true, col);
  const label = ds.data.labels[col];
  const failed = trial.formulaErrors?.[label];
  if (failed) return { ok: false, error: failed };
  commit(id, "set column formula", (d) => ({ ...trial, formulaErrors: d.formulaErrors && Object.fromEntries(Object.entries(d.formulaErrors).filter(([k]) => k !== label)) }));
  const message = `"${label}" keeps its formula (recalculates: ${modeLabel(mode)})`;
  get().setStatus(message);
  return { ok: true, message };
}

/** Change only the recalculation choice of column `col`. */
export function setColumnFormulaMode(id: string, col: number, mode: ColFormulaMode): void {
  const f = get().datasets.find((d) => d.id === id)?.colFormulas?.[col];
  if (!f || f.mode === mode) return;
  commit(id, "set recalculation", (d) => ({ ...d, colFormulas: { ...d.colFormulas, [col]: { ...f, mode } } }));
}

/** The "when asked" recalculation: column `col`, or every kept formula that is not "never". */
export async function recalcColumnFormulas(id: string, col?: number): Promise<void> {
  const ds = get().datasets.find((d) => d.id === id);
  if (!ds?.colFormulas) return;
  const ext = formulaExtension() ?? (await loadFormulaExtension().then(() => formulaExtension()).catch(() => null)); // Recalculate now loads the module
  if (!ext) return void get().setStatus("the formula module did not load; try again", "danger");
  commit(id, "recalculate", (d) => ext.calcColumns(d, true, col));
  get().setStatus(col === undefined ? "recalculated the columns that keep a formula" : `recalculated "${ds.data.labels[col]}"`);
}

/** Take the formula off columns `cols`; their values stay. */
export function dropColumnFormulas(id: string, cols: readonly number[]): void {
  if (!get().datasets.find((d) => d.id === id)?.colFormulas) return;
  commit(id, "remove column formula", (d) => without(d, cols));
}
