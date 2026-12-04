// Set or remove a missing-value code on worksheet columns (W22): one undo step. Lazy: the column menu loads it.
// The model is lib/missingCodes.ts: a cell holding the code is stored as missing, its number kept; removing the code
// gives the numbers back exactly.

import { noteCellEdit } from "../lib/api/datasetCache";
import { patchColumnProps } from "../lib/columnProps";
import { applyCodes, codesOf, type MissingCode, releaseCodes } from "../lib/missingCodes";
import { editRefusalNotice, isRederived } from "../lib/rederived";
import { PROTECTED_NOTICE } from "../lib/sheetProtection";
import type { Dataset } from "../lib/types";
import { installMissingSweep } from "./missingSweep";
import { resolvePendingEdit } from "./pendingEdit";
import { recompute, useApp } from "./useApp";

const get = useApp.getState;

/** The value columns a code can be set on: not the X column, not a computed column. */
export function codeColumns(ds: Dataset): number[] {
  const base = ds.data.labels.length - (ds.formulas?.length ?? 0);
  return Array.from({ length: base }, (_, c) => c);
}

/** Give `cols` the codes `codes` (an empty list removes them). Returns how many cells changed state. */
export function setMissingCodes(id: string, cols: readonly number[], codes: readonly MissingCode[]): number {
  const ds = get().datasets.find((d) => d.id === id);
  if (!ds) return 0;
  const why = ds.protectedSheet ? PROTECTED_NOTICE : isRederived(ds) ? editRefusalNotice(ds) : null;
  if (why) {
    get().setStatus(`missing-value code not changed: ${why}`, "danger");
    return 0;
  }
  if (resolvePendingEdit(get, ds, "setting a missing-value code", () => void setMissingCodes(id, cols, codes))) return 0;
  const allowed = new Set(codeColumns(ds));
  const todo = cols.filter((c) => allowed.has(c));
  if (todo.length === 0) {
    get().setStatus("missing-value code not set: the X column and computed columns have none");
    return 0;
  }
  let changed = 0;
  get().recordHistory("missing-value code");
  useApp.setState((s) => ({
    datasets: s.datasets.map((d) => {
      if (d.id !== id) return d;
      let data = d.data;
      let props = d.columnProps;
      for (const c of todo) {
        const had = codesOf(props, c).numbers;
        const now = codes.filter((x): x is number => typeof x === "number");
        const before = data;
        data = releaseCodes(data, c, had.filter((x) => !now.includes(x)));
        data = applyCodes(data, c, now);
        if (data !== before) changed += data.values.reduce((n, row, r) => n + (Object.is(row[c], before.values[r][c]) ? 0 : 1), 0);
        props = patchColumnProps(props, c, { missing: [...codes] });
      }
      let next: Dataset = { ...d, data, columnProps: props, peakTable: undefined };
      if (d.formulas?.length && data !== d.data) next = recompute(next);
      noteCellEdit(d.data, next.data);
      return next;
    }),
  }));
  if (codes.some((c) => typeof c === "number")) installMissingSweep();
  get().touchDataset(id);
  const list = codes.map((c) => (typeof c === "number" ? String(c) : `"${c}"`)).join(", ");
  get().setStatus(
    codes.length === 0
      ? `missing-value code removed from ${todo.length} column${todo.length === 1 ? "" : "s"}: ${changed} cell${changed === 1 ? "" : "s"} back as numbers`
      : `${list} is missing in ${todo.length} column${todo.length === 1 ? "" : "s"}: ${changed} cell${changed === 1 ? "" : "s"} left out of plots, fits and statistics (removing the code brings the numbers back)`,
  );
  return changed;
}
