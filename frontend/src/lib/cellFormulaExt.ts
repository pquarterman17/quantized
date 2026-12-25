// The cell-formula half of the formula extension (lib/formulaExt.ts), split out of lib/formulaRefs.ts (at its size ceiling):
// the evaluator, the row and column operations and the text helpers, plus the slots through which the EAGER slicer and
// recalculation graph reach the row rewrite and the sheets a worksheet reads (lib/rowSidecars.ts).

import { calcAll, cellCycleReason, formulaProblem, sheetsReadBy } from "./cellFormulaRun";
import { cellRenameRefusal, renameInCells } from "./cellFormulaRename";
import { renameRefusal, renameSheetRefs } from "./sheetRefs";
import { cellOrderRefusal, relabelCells, rewriteCellRowsOf } from "./cellFormulaRows";
import { countCellFormulas, scanRefs, shiftFormula, withCellFormulas } from "./cellFormulaRefs";
import { canonicalFunctions } from "./formulaCanonical";
import { pastedFormulaProblem, typedFormulaProblem } from "./formulaExcel";
import type { FormulaExtension } from "./formulaExt";
import { cellFormulaHooks } from "./rowSidecars";
import type { Dataset } from "./types";

Object.assign(cellFormulaHooks, {
  rows: rewriteCellRowsOf,
  reads: (d: Dataset, all: readonly Dataset[]) => sheetsReadBy(d).flatMap((n) => all.filter((o) => o.name === n && o.id !== d.id).map((o) => o.id)),
});

export const cellExtension: Pick<FormulaExtension, "calcColumns" | "cellOrderRefusal" | "cellSheetsRead" | "cells" | "renameSheetRefs" | "renameRefusal"> = {
  // The rename of a worksheet reaches the sheet("…") links and the cell formulas that read it by name, in one result.
  renameSheetRefs: (datasets, id, newName, oldName) => {
    const first = renameSheetRefs(datasets, id, newName);
    if (oldName === undefined) return first;
    const second = renameInCells(first.datasets, id, oldName, newName);
    return { datasets: second.datasets, changed: [...new Set([...first.changed, ...second.changed])] };
  },
  renameRefusal: (datasets, id, newName) => renameRefusal(datasets, id, newName) ?? cellRenameRefusal(datasets, id, newName),
  calcColumns: calcAll,
  cellOrderRefusal,
  cellSheetsRead: sheetsReadBy,
  cells: {
    problem: formulaProblem,
    cycleReason: cellCycleReason,
    refs: (text) => scanRefs(text.slice(1)).map((r) => ({ sheet: r.sheet, col: r.col, text: text.slice(1 + r.start, 1 + r.end) })),
    typed: typedFormulaProblem,
    pasted: pastedFormulaProblem,
    put: (cf, changes) => withCellFormulas(cf, changes.map((c) => ({ ...c, text: c.text === null ? null : canonicalFunctions(c.text) }))),
    count: countCellFormulas,
    shift: shiftFormula,
    relabel: relabelCells,
  },
};

export { setCellSheetSource } from "./cellFormulaRun";
