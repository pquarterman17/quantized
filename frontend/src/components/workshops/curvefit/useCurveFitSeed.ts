// Applies a pending `store/curveFitSeed` (an imported Origin fit reopened) to the
// Curve Fit panel: picks its model, fills the start table once that model's rows
// exist, then sets the weighting and the fit's rows (all rows when it used all).
// Runs after useCurveFit's own row effect so the seed wins the commit.

import { useEffect, useRef, useSyncExternalStore } from "react";

import type { AnalysisSelection } from "../../../lib/analysisSelection";
import { rowsFromModel, type FitParamRow } from "../../../lib/fitParams";
import type { FitModel, WeightMode } from "../../../lib/types";
import { useAnalysisSelection } from "../../../store/analysisSelection";
import { consumeCurveFitSeed, peekCurveFitSeed, subscribeCurveFitSeed, type CurveFitSeed } from "../../../store/curveFitSeed";

/** The seed's value where it has one; else the model's, unless it would exclude the start. */
function bound(own: number | null | undefined, model: string, start: number, side: "min" | "max"): string {
  if (own != null) return String(own);
  if (model === "") return "";
  const inside = side === "min" ? start >= Number(model) : start <= Number(model);
  return inside ? model : "";
}

export function useCurveFitSeed(
  datasetId: string | undefined,
  modelName: string,
  model: FitModel | undefined,
  setModelName: (name: string) => void,
  setParamRows: (rows: FitParamRow[]) => void,
  setWeightMode: (mode: WeightMode) => void,
  setManualKey: (key: number | null) => void,
  selection: AnalysisSelection | null,
): void {
  const seed = useSyncExternalStore(subscribeCurveFitSeed, () => peekCurveFitSeed(datasetId));
  const rowsFor = useRef<CurveFitSeed | null>(null); // the seed whose rows still wait for a selection
  useEffect(() => {
    if (!seed) return;
    if (seed.model !== modelName) {
      setModelName(seed.model);
      return;
    }
    if (!model || model.name !== seed.model || model.paramNames.length !== seed.p0.length) return;
    setParamRows(rowsFromModel(model).map((row, i) => ({
      ...row,
      start: String(seed.p0[i]),
      fixed: seed.fixed?.[i] === true,
      min: bound(seed.lower?.[i], row.min, seed.p0[i]!, "min"),
      max: bound(seed.upper?.[i], row.max, seed.p0[i]!, "max"),
    })));
    setManualKey(seed.weightChannel ?? null);
    setWeightMode(seed.weightChannel === undefined ? "none" : "manual");
    rowsFor.current = seed;
    consumeCurveFitSeed(seed);
  }, [seed, modelName, model, setModelName, setParamRows, setWeightMode, setManualKey]);
  useEffect(() => {
    const due = rowsFor.current;
    if (!due || due.datasetId !== datasetId || !selection?.items.some((item) => item.datasetId === datasetId)) return;
    rowsFor.current = null;
    const rowRange = due.rows ? { from: due.rows[0], to: due.rows[1] } : null;
    useAnalysisSelection.getState().updateItem(due.datasetId, { range: null, rowRange }, "curvefit");
  });
}
