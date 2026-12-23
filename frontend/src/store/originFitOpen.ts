// "Open in Curve Fit" for an imported Origin fit: point the plot at the fit's X and Y,
// seed the model, start values, settings, rows and weighting, open the panel
// (store/curveFitSeed.ts). Rows Origin left out for a masked cell are excluded (undoable).

import type { OriginFitSession } from "../lib/originFitSessions";
import { excludedSet } from "../lib/rowstate";
import { seedCurveFit } from "./curveFitSeed";
import { useApp } from "./useApp";

export function openOriginFitInCurveFit(datasetId: string, s: OriginFitSession): void {
  if (!s.model || !s.p0 || s.yChannel === undefined) return;
  const app = useApp.getState();
  app.setActive(datasetId);
  app.setStageTab("plot");
  app.setXKey(s.xChannel ?? null);
  app.setYKeys([s.yChannel]);
  if (s.maskedRows?.length) {
    const ds = app.datasets.find((d) => d.id === datasetId);
    app.setRowsExcluded(datasetId, [...excludedSet(ds), ...s.maskedRows]); // it replaces the set
  }
  seedCurveFit({
    datasetId,
    model: s.model,
    p0: s.p0,
    fixed: s.fixed,
    lower: s.lower,
    upper: s.upper,
    rows: s.rows,
    weightChannel: s.weightChannel,
  });
  app.setCurveFitOpen(true);
}
