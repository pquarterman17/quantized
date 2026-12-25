// The worksheet's formula bar state: the formula and name boxes, the pending
// add, and the inline alert (extracted from useWorksheetView so the hook stays
// under its size pin). Every new column goes through the lazy derived-expression
// path (store/derivedColumnRun.ts): unit derived from the operands, fitted
// values resolved, optional propagated σ bound as its error — or refused, with why.

import { useRef, useState } from "react";

import type { Dataset } from "../../../lib/types";

export interface FormulaBar {
  formula: string;
  setFormula: (v: string) => void;
  colName: string;
  setColName: (v: string) => void;
  addColumn: (errors: boolean) => void;
  addColumnPending: boolean;
  err: string | null;
}

export function useFormulaBar(ds: Dataset, setStatus: (message: string) => void): FormulaBar {
  const [formula, setFormula] = useState("");
  const [colName, setColName] = useState("");
  // #6: addColumn is async (commitColumn), and the formula/name boxes clear
  // only once it settles — a ref (synchronous, unlike useState) so a SECOND
  // Enter/click arriving before the first render sees it too, not just the
  // eventual one.
  const addPendingRef = useRef(false);
  const [addColumnPending, setAddColumnPending] = useState(false);
  const [err, setErr] = useState<string | null>(null);

  async function commitColumn(name: string, expr: string, errors: boolean): Promise<boolean> {
    const [{ addDerivedColumn }, { typedFormulaProblem }] = await Promise.all([import("../../../store/derivedColumnRun"), import("../../../lib/formulaExcel")]);
    const refused = typedFormulaProblem(expr);
    if (refused) {
      setStatus(refused);
      setErr(refused);
      return false;
    }
    const r = await addDerivedColumn(ds.id, { name, expr, propagate: errors });
    if (r.ok) setStatus(r.message);
    setErr(r.ok ? (r.warning ?? null) : r.error); // added with a warning (audit #17): inline too
    return r.ok;
  }

  // Clearing the box clears the alert a refused formula left behind (pass 17 C2).
  function editFormula(v: string) {
    setFormula(v);
    if (!v.trim()) setErr(null);
  }

  function addColumn(propagate: boolean) {
    if (addPendingRef.current) return; // #6: ignore a repeat Enter/click while one is in flight
    addPendingRef.current = true;
    setAddColumnPending(true);
    setErr(null);
    void commitColumn(colName, formula, propagate).then((ok) => {
      addPendingRef.current = false;
      setAddColumnPending(false);
      if (!ok) return;
      setFormula("");
      setColName("");
    });
  }

  return { formula, setFormula: editFormula, colName, setColName, addColumn, addColumnPending, err };
}
