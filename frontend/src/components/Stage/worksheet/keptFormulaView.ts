// How a data column's kept formula (lib/columnFormulas.ts) shows in the worksheet header: the first line of its
// Comments row reads "ƒ = <formula> · automatic"; the user's own comment follows, and the tooltip holds both.

import { COL_FORMULA_MODES, formulaColumnsAmong } from "../../../lib/columnFormulas";
import type { ColumnProps } from "../../../lib/columnProps";
import { onLoadFailure, runLazy } from "../../../lib/runLazy";
import { historyMark, mergeHistorySince } from "../../../store/worksheetGrow";
import { askConfirm } from "../../overlays/ConfirmDialog";
import type { Dataset } from "../../../lib/types";
import type { ContextMenuItem } from "../../overlays/ContextMenu";

/** `columnProps` with each kept formula's header text in `formula`, or `props` itself when no column keeps one. */
export function withKeptFormulas(props: Dataset["columnProps"], kept: Dataset["colFormulas"]): Dataset["columnProps"] {
  if (!kept) return props;
  const out: Record<number, ColumnProps> = { ...props };
  for (const [c, f] of Object.entries(kept)) {
    const mode = COL_FORMULA_MODES.find((m) => m.value === f.mode)?.label.toLowerCase() ?? f.mode;
    out[Number(c)] = { ...out[Number(c)], formula: `ƒ = ${f.expr} · ${mode}` };
  }
  return out;
}

/** The header's Comments-row text for one column: its kept formula, then its comment. */
export const headNote = (p: ColumnProps | undefined): string | undefined => (p?.formula ? (p.comment ? `${p.formula}\n${p.comment}` : p.formula) : p?.comment);

/** Typing, pasting or filling into `cols` of `ds`: when some keep a formula, ask once whether it goes, then run `go`.
 *  Yes: the formula comes off those columns and the cells are written, as ONE undo step. No: nothing changes. */
export function askThenEdit(ds: Dataset | undefined, cols: readonly number[], go: () => void): void {
  const hit = formulaColumnsAmong(ds?.colFormulas, cols);
  if (!ds || hit.length === 0) return go();
  const names = hit.map((c) => `"${ds.data.labels[c]}"`).join(", ");
  void askConfirm(
    `${names} ${hit.length === 1 ? "is" : "are"} calculated from a formula`,
    "Editing these cells removes the formula and keeps the values; otherwise the next recalculation would overwrite your edit. Undo puts the formula back.",
    "Remove the formula",
    true,
  ).then(async (ok) => {
    if (!ok) return;
    const store = await lazyStore();
    const mark = historyMark();
    store.dropColumnFormulas(ds.id, hit);
    go();
    mergeHistorySince(mark, "edit cells");
  }, onLoadFailure);
}

/** A cell committed from the editor: text that starts with `=` in a number column is a cell formula (lib/cellFormulaRefs.ts), anything
 *  else a value, which first asks when its column keeps a formula. A refused formula says why (store/cellFormulaRun.ts). */
export function editCell(ds: Dataset, row: number, col: number, value: number, text: string | undefined, write: () => void): void {
  const type = ds.columnProps?.[col]?.type;
  if (!text?.startsWith("=") || type === "text" || type === "mixed") return askThenEdit(ds, [col], write);
  void runLazy("Loading…", () => import("../../../store/cellFormulaRun")).then((m) => m.typeCellFormula(ds.id, row, col, text), onLoadFailure);
  void value;
}

const lazyStore = () => runLazy("Loading…", () => import("../../../store/columnFormulaRun"));

/** The header menu's entries for a data column that keeps a formula: when it recalculates, Recalculate, Remove. */
export function keptFormulaItems(ds: Dataset, col: number): ContextMenuItem[] {
  const f = ds.colFormulas?.[col];
  if (!f) return [];
  return [
    { separator: true },
    ...COL_FORMULA_MODES.map((m) => ({
      label: `${m.value === f.mode ? "● " : "○ "}Recalculate: ${m.label.toLowerCase()}`,
      title: m.value === "auto" ? "Recalculate this column whenever a column it reads changes" : m.value === "manual" ? "Recalculate only when you choose Recalculate now" : "Keep the formula as a description; never run it again",
      run: () => void lazyStore().then((s) => s.setColumnFormulaMode(ds.id, col, m.value), onLoadFailure),
    })),
    { label: "Recalculate now", disabled: f.mode === "never", title: f.mode === "never" ? "this column's formula is set to never recalculate" : undefined, run: () => void lazyStore().then((s) => s.recalcColumnFormulas(ds.id, col), onLoadFailure) },
    { label: "Remove the formula (keep the values)", run: () => void lazyStore().then((s) => s.dropColumnFormulas(ds.id, [col]), onLoadFailure) },
  ];
}
