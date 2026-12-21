// Small-angle scattering window — the model-fit settings (sphere, shell or cylinder): which model, and a
// start value and a hold for each parameter. The registry (name, parameters, start values, which are
// held because the data cannot tell them apart) comes from the Curve Fit model list.

import { useEffect, useState } from "react";

import { listFitModels } from "../../../lib/api/curvefit";
import type { FitModel } from "../../../lib/types";

export interface SansModelRow {
  start: string;
  held: boolean;
}

const DEFAULT_MODEL = "SANS sphere";

export function useSansModel(enabled: boolean, seed: Record<string, unknown> | undefined) {
  const [models, setModels] = useState<FitModel[]>([]);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [name, setNameRaw] = useState<string>(() => (typeof seed?.modelName === "string" ? seed.modelName : DEFAULT_MODEL));
  const [rows, setRows] = useState<SansModelRow[]>(() => seededRows(seed?.modelRows));
  useEffect(() => {
    if (!enabled || models.length > 0) return;
    let live = true;
    listFitModels()
      .then((r) => { if (live) setModels(r.models.filter((m) => m.category === "SANS")); })
      .catch(() => { if (live) setLoadError("The list of small-angle models could not be loaded."); });
    return () => { live = false; };
  }, [enabled, models.length]);
  const spec = models.find((m) => m.name === name) ?? null;
  // Fresh rows for a model (its own holds, no typed start values) unless the seed carries them for this very model.
  useEffect(() => {
    if (!spec) return;
    setRows((prev) => (prev.length === spec.nParams ? prev : spec.paramNames.map((_, k) => ({ start: "", held: spec.hold?.[k] === true }))));
  }, [spec]);
  const setName = (n: string): void => { setNameRaw(n); setRows([]); };
  const setRow = (k: number, patch: Partial<SansModelRow>): void => setRows((prev) => prev.map((r, j) => (j === k ? { ...r, ...patch } : r)));
  return { models, spec, name, setName, rows, setRow, loadError };
}

function seededRows(v: unknown): SansModelRow[] {
  if (!Array.isArray(v)) return [];
  return v.map((r) => ({ start: typeof r?.start === "string" ? r.start : "", held: r?.held === true }));
}

export type SansModelState = ReturnType<typeof useSansModel>;
