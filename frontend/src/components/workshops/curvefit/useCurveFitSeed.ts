// Applies a pending `store/curveFitSeed` (an imported Origin fit reopened) to the
// Curve Fit panel: picks its model, then fills the start table once that model's
// rows exist. Runs after useCurveFit's own row effect so the seed wins the commit.

import { useEffect, useSyncExternalStore } from "react";

import { rowsFromModel, type FitParamRow } from "../../../lib/fitParams";
import type { FitModel } from "../../../lib/types";
import { consumeCurveFitSeed, peekCurveFitSeed, subscribeCurveFitSeed } from "../../../store/curveFitSeed";

export function useCurveFitSeed(
  datasetId: string | undefined,
  modelName: string,
  model: FitModel | undefined,
  setModelName: (name: string) => void,
  setParamRows: (rows: FitParamRow[]) => void,
): void {
  const seed = useSyncExternalStore(subscribeCurveFitSeed, () => peekCurveFitSeed(datasetId));
  useEffect(() => {
    if (!seed) return;
    if (seed.model !== modelName) {
      setModelName(seed.model);
      return;
    }
    if (!model || model.name !== seed.model || model.paramNames.length !== seed.p0.length) return;
    setParamRows(rowsFromModel(model).map((row, i) => ({ ...row, start: String(seed.p0[i]) })));
    consumeCurveFitSeed(seed);
  }, [seed, modelName, model, setModelName, setParamRows]);
}
