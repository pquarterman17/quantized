// "Show formulas" (Excel's Ctrl+`): a VIEW of one worksheet window that draws each formula cell's
// text where its value would be. Nothing is written, so nothing is undoable and nothing is saved:
// like the Stats footer, the toggle is per window and is not persisted (the other per-window view
// toggles are not either; hidden and frozen columns are the persisted ones, because they are
// per-sheet properties).
//
// The text is exactly what Set Column Values shows in its formula box for that column: the stored
// expression with a row-range wrapper taken off (`unwrapRange`), a `let` as the user typed it, a
// named range as `rng("Name")`. A column with no expression (a recode, a factor, derived σ) has no
// text to show and keeps its values.

import { useLayoutEffect, useMemo, useRef, useState } from "react";

import { unwrapRange } from "../../../lib/setColumnValues";
import type { Dataset } from "../../../lib/types";
import { registerFormulaToggle, STAGE_SHEET_KEY } from "../../../lib/worksheetTarget";
import type { CellFormatter } from "./cellFormat";
import { type CellFx, useCellFx } from "./cellFormulaView";

/** A formula column's text, and the 1-based rows it covers (blank bounds = the first / last row). */
export interface FormulaText { text: string; from: number; to: number }

/** Formula text by column index, for the computed columns that have an expression. */
export function formulaTextByColumn(ds: Dataset): Record<number, FormulaText> {
  const base = ds.data.labels.length - (ds.formulas?.length ?? 0);
  const out: Record<number, FormulaText> = {};
  for (const [c, f] of Object.entries(ds.colFormulas ?? {})) out[Number(c)] = { text: f.expr, from: 1, to: Infinity }; // a data column that keeps its formula
  (ds.formulas ?? []).forEach((f, i) => {
    if (f.expr.trim() && !f.recode) {
      const u = unwrapRange(f.expr);
      out[base + i] = { text: u.expr, from: Number(u.from || 1), to: Number(u.to || Infinity) };
    }
  });
  return out;
}

/** `fmtOf` with each formula column drawn as its text, on the rows the formula covers only: a
 *  range-limited column keeps its own (blank) cells outside the range. */
export function withFormulaText(fmtOf: (col: number) => CellFormatter, text: Record<number, FormulaText> | undefined): (col: number) => CellFormatter {
  if (!text) return fmtOf;
  return (col) => {
    const t = text[col];
    if (t === undefined) return fmtOf(col);
    const own = fmtOf(col);
    return (v, row = 0) => (row >= t.from - 1 && row < t.to ? t.text : own(v, row));
  };
}

export interface ShowFormulas {
  on: boolean;
  toggle: () => void;
  /** The text to draw, or undefined while the view is off. */
  cells: Record<number, FormulaText> | undefined;
  /** The cell formulas (./cellFormulaView.ts). */
  fx: CellFx | undefined;
}

export function useShowFormulas(ds: Dataset, windowId?: string): ShowFormulas {
  const [on, setOn] = useState(false);
  const cells = useMemo(() => (on ? formulaTextByColumn(ds) : undefined), [on, ds]);
  // The palette's Show formulas acts on the worksheet in front (lib/worksheetTarget.ts). It returns the reason, as the
  // menu's disabled entry does, when the sheet has no formula column to show.
  const latest = useRef({ on, ds });
  latest.current = { on, ds };
  // A LAYOUT effect: a passive one runs after the sheet is on screen, and the command given in between was refused.
  useLayoutEffect(() => {
    const why = (): string | null => {
      const { on: now, ds: sheet } = latest.current;
      return !now && Object.keys(formulaTextByColumn(sheet)).length === 0 && !sheet.colFormulas ? `Show formulas: "${sheet.name}" has no formula columns` : null;
    };
    return registerFormulaToggle(
      windowId ?? STAGE_SHEET_KEY,
      () => {
        const reason = why();
        if (!reason) setOn((v) => !v);
        return reason;
      },
      () => ({ on: latest.current.on, why: why() }),
    );
  }, [windowId]);
  return { on, toggle: () => setOn((v) => !v), cells, fx: useCellFx(ds, on) };
}
