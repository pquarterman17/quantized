// Error propagation — state hook. The form starts from the active dataset when
// that dataset is a saved result of this tool (so it can be re-run), runs
// /api/errors/propagate, and adds the result to the Library.

import { useEffect, useState } from "react";

import { propagateError, type PropagateResponse } from "../../../lib/api/errorPropagation";
import { listFitModels } from "../../../lib/api/curvefit";
import { nextDatasetId, useActiveDataset, useApp } from "../../../store/useApp";
import { useLatestRun } from "../workbench/useLatestRun";
import { emptyForm, errorPropStruct, fitQuantities, formFromDataset, quantity, toRequest, type Form, type QuantityRow } from "./errorProp";

export function useErrorProp() {
  const active = useActiveDataset();
  const addDataset = useApp((s) => s.addDataset);
  const [form, setForm] = useState<Form>(() => formFromDataset(active) ?? emptyForm());
  const [result, setResult] = useState<{ key: string; form: Form; res: PropagateResponse } | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const begin = useLatestRun("error-propagation");

  // The active worksheet's saved fit can supply quantities, named as its model names them.
  const fitModel = active?.fitSpec?.params ? active.fitSpec.model : null;
  const [names, setNames] = useState<{ model: string; names: string[] } | null>(null);
  useEffect(() => {
    if (!fitModel) return;
    let live = true;
    void listFitModels().then(({ models }) => {
      if (live) setNames({ model: fitModel, names: models.find((m) => m.name === fitModel)?.paramNames ?? [] });
    }, () => undefined);
    return () => { live = false; };
  }, [fitModel]);
  const fromFit = names && names.model === fitModel ? fitQuantities(active, names.names) : [];

  const req = toRequest(form);
  const key = JSON.stringify(form, (k, v: unknown) => (k === "key" ? undefined : v));
  const patch = (p: Partial<Form>) => setForm((f) => ({ ...f, ...p }));

  const start = async () => {
    if (busy || !("request" in req)) return;
    const current = begin();
    setBusy(true);
    setError(null);
    try {
      const res = await propagateError(req.request);
      if (current()) setResult({ key, form, res });
    } catch (e) {
      if (current()) {
        setResult(null);
        setError(e instanceof Error ? e.message : "the propagation failed");
      }
    } finally {
      if (current()) setBusy(false);
    }
  };

  const save = () => {
    if (!result || result.key !== key) return;
    const data = errorPropStruct(result.form, result.res);
    addDataset({ id: nextDatasetId(), name: `${data.labels[0]} = ${result.form.expression}`, data });
  };

  return {
    form, patch,
    setRow: (i: number, p: Partial<QuantityRow>) => setForm((f) => ({ ...f, rows: f.rows.map((r, j) => (j === i ? { ...r, ...p } : r)) })),
    addRow: () => setForm((f) => ({ ...f, rows: [...f.rows, quantity()] })),
    removeRow: (i: number) => setForm((f) => ({ ...f, rows: f.rows.filter((_, j) => j !== i) })),
    fitModel: fromFit.length ? fitModel : null,
    // Replaces rows of the same name, keeps the others.
    useFit: () => setForm((f) => ({ ...f, rows: [...f.rows.filter((r) => r.value.trim() !== "" && !fromFit.some((q) => q.name === r.name)), ...fromFit] })),
    problem: "problem" in req ? req.problem : null,
    busy, error, result, stale: result !== null && result.key !== key, start, save,
  };
}
