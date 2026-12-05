// The evaluator behind a data column's kept formula (lib/columnFormulas.ts); lazy: it registers with the formula
// extension (lib/formulaExt.ts) and the eager `recompute` reaches it there. It reuses the column-formula engine
// whole (`applyFormulasWithErrors`: the same parser, functions and missing-value rules), one formula at a time over
// the data columns, in an order where a column that reads another kept column comes after it.

import { applyFormulasWithErrors, baseColumns, channelLetter, referencedColumns } from "./formula";
import { asAlreadyComputed } from "./formulaInputs";
import type { Dataset } from "./types";

const NAME = "(kept formula)";

/** `d` with its kept column formulas evaluated: the automatic ones, plus the "when asked" ones when `manual`, and only
 *  the column `only` when it is given (whatever its mode: the user asked). The computed columns after the data columns are NOT refreshed here (the caller's
 *  `recompute` does). A formula that fails leaves its column blank (missing). The result's `formulaErrors` holds the kept columns' errors ONLY, keyed by label: the caller adds the computed columns' own from their pass. */
export function calcColumnFormulas(d: Dataset, manual = false, only?: number): Dataset {
  const cf = d.colFormulas;
  if (!cf) return d;
  const nComputed = d.formulas?.length ?? 0;
  const baseCount = d.data.labels.length - nComputed;
  const run = Object.keys(cf).map(Number).filter((c) => c < baseCount && (only === undefined ? cf[c].mode === "auto" || (manual && cf[c].mode === "manual") : c === only));
  if (!run.length) return { ...d, formulaErrors: undefined }; // the kept columns' errors only: nothing ran, nothing failed
  const byLetter = new Map(run.map((c) => [channelLetter(c), c]));
  const order: number[] = [];
  const state = new Map<number, 1 | 2>(); // 1 = on the path being walked, 2 = done
  const errors: Record<number, string> = {};
  const visit = (c: number): void => {
    if (state.get(c) === 2) return;
    state.set(c, 1);
    for (const dep of referencedColumns(cf[c].expr).letters) {
      const dc = byLetter.get(dep);
      if (dc === undefined) continue;
      if (state.get(dc) === 1) errors[c] = `circular: ${channelLetter(c)} and ${dep} read each other`;
      else visit(dc);
    }
    state.set(c, 2);
    order.push(c);
  };
  run.forEach(visit);
  const base = baseColumns(asAlreadyComputed(d.data), nComputed);
  const values = base.values.map((row) => [...row]);
  for (const c of order) {
    if (errors[c]) {
      values.forEach((row) => (row[c] = Number.NaN));
      continue;
    }
    const late = referencedColumns(cf[c].expr).letters.find((l) => l !== "x" && letterIndex(l) >= baseCount);
    if (late) {
      errors[c] = `reads ${late}, a computed column that comes after the data columns`;
      values.forEach((row) => (row[c] = Number.NaN));
      continue;
    }
    const pass = applyFormulasWithErrors({ ...base, values }, [{ name: NAME, expr: cf[c].expr }]);
    if (pass.errors[NAME]) errors[c] = pass.errors[NAME];
    pass.data.values.forEach((row, r) => (values[r][c] = row[row.length - 1]));
  }
  const rows = d.data.values.map((row, r) => (nComputed ? [...values[r], ...row.slice(baseCount)] : values[r]));
  const named: Record<string, string> = {};
  for (const [c, e] of Object.entries(errors)) named[d.data.labels[Number(c)]] = e;
  return { ...d, data: { ...d.data, values: rows }, formulaErrors: Object.keys(named).length ? named : undefined };
}

/** 0-based channel index of a letter label (A=0, Z=25, AA=26). */
function letterIndex(letter: string): number {
  let n = 0;
  for (const ch of letter) n = n * 26 + (ch.charCodeAt(0) - 64);
  return n - 1;
}

/** A worksheet that was waiting for the formula module (an error on it): its kept formulas calculated, then its computed
 *  columns, each column's error from its own pass. Called once, when the module has loaded (lib/formulaRefs.ts). */
export function recalcAfterLoad(d: Dataset, calc: (d: Dataset) => Dataset = calcColumnFormulas): Dataset {
  const k = calc(d);
  if (!k.formulas?.length) return k;
  const { data, errors } = applyFormulasWithErrors(baseColumns(k.data, k.formulas.length), k.formulas);
  const all = { ...(d.colFormulas ? k.formulaErrors : undefined), ...errors }; // without kept formulas `k` is `d`, whose errors are the old waiting ones
  return { ...k, data, formulaErrors: Object.keys(all).length ? all : undefined };
}
