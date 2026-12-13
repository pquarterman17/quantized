// Plot against the row number (lib/rowNumberColumn.ts): add the sheet's "Row number" column when it has none, then make it the X.

import { ROW_NUMBER_EXPR, ROW_NUMBER_LABEL, rowNumberChannel } from "../lib/rowNumberColumn";
import { asOneEditStep } from "./undoStep";
import { useApp } from "./useApp";
import "./moreActionsReady"; // addFormula / updateFormula bodies (bundle diet slice 41): this module reads their boolean result

/** The channel of worksheet `id`'s row-number column, adding the column first (one undo entry) when it has none; null when the sheet
 *  refuses a new column (protected, linked, ...: `addFormula` says why in the status line). */
export function ensureRowNumberChannel(id: string): number | null {
  const get = useApp.getState;
  const have = rowNumberChannel(get().datasets.find((d) => d.id === id));
  if (have !== null) return have;
  const taken = new Set(get().datasets.find((d) => d.id === id)?.data.labels);
  let name = ROW_NUMBER_LABEL;
  for (let k = 2; taken.has(name); k++) name = `${ROW_NUMBER_LABEL} ${k}`;
  if (!get().addFormula(id, name, ROW_NUMBER_EXPR)) return null;
  return rowNumberChannel(get().datasets.find((d) => d.id === id));
}

/** Make the focused plot's X the row number of worksheet `id`: one undo step. */
export function pickRowNumberX(id: string): boolean {
  const get = useApp.getState;
  return asOneEditStep(get, "plot against row number", () => {
    const channel = ensureRowNumberChannel(id);
    if (channel === null) return false;
    get().setXKey(channel);
    return true;
  });
}
