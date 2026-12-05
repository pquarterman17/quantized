// How a cell formula (lib/cellFormulaRefs.ts) shows in the worksheet grid: a corner mark, the formula (or its error) as
// the tooltip, the error's short form (`#REF`, `#DIV/0`, `#CYCLE`, `#NAME`) in the cell, the formula text itself while
// "Show formulas" is on, and a pending mark while the formula module has not loaded (the number stored is then not
// known to be current, so it is never shown as if it were).

import { useEffect, useMemo, useRef } from "react";

import type { CellFormulas } from "../../../lib/cellFormulaRefs";
import { formulaExtension } from "../../../lib/formulaExt";
import { onLoadFailure, runLazy } from "../../../lib/runLazy";
import { CELL_FORMULAS_KEY } from "../../../lib/rowSidecars";
import type { Dataset } from "../../../lib/types";

export interface CellFx {
  expr: CellFormulas;
  err?: Record<string, string>;
  show: boolean;
}

export interface FxCell {
  formula: string;
  shown?: string;
  title: string;
  error: boolean;
}

/** What to draw for cell (`row`, `col`) when it holds a formula, or undefined. */
export function fxCell(fx: CellFx | undefined, col: number, row: number): FxCell | undefined {
  const formula = fx?.expr[String(col)]?.[String(row)];
  if (!fx || formula === undefined) return undefined;
  const reason = fx.err?.["*"] ? "… — the formula module has not loaded yet; this number may not be current" : fx.err?.[`${col}:${row}`];
  if (reason) return { formula, shown: fx.show ? formula : reason.split(" — ")[0] === "…" ? "…" : reason.split(" — ")[0], title: `${formula}\n${reason}`, error: true };
  return { formula, shown: fx.show ? formula : undefined, title: formula, error: false };
}

/** The cell-formula view of `ds` for the grid, or undefined when it holds none. */
export function useCellFx(ds: Dataset, show: boolean): CellFx | undefined {
  const expr = ds.data.metadata?.[CELL_FORMULAS_KEY] as CellFormulas | undefined;
  const done = useRef<string | null>(null);
  const loaded = formulaExtension() !== null;
  // A file's formulas arrive with their numbers but not their errors (derived, never saved): calculate once when the sheet is first shown.
  useEffect(() => {
    if (!expr || !loaded || done.current === ds.id) return;
    done.current = ds.id;
    if (ds.cellFormulaErrors === undefined) void runLazy("Calculating…", () => import("../../../store/cellFormulaRun")).then((m) => m.refreshCellFormulas(ds.id), onLoadFailure);
  }, [expr, loaded, ds.id, ds.cellFormulaErrors]);
  // until the module has loaded no stored number is known to be current
  return useMemo(() => (expr ? { expr, err: loaded ? ds.cellFormulaErrors : { "*": "…" }, show } : undefined), [expr, ds.cellFormulaErrors, show, loaded]);
}
