// "Open in Curve Fit" for an imported Origin fit: point the plot at the fit's X and Y,
// seed the model and start values, open the panel (store/curveFitSeed.ts).

import type { OriginFitSession } from "../lib/originFitSessions";
import { seedCurveFit } from "./curveFitSeed";
import { useApp } from "./useApp";

export function openOriginFitInCurveFit(datasetId: string, s: OriginFitSession): void {
  if (!s.model || !s.p0) return;
  const app = useApp.getState();
  app.setActive(datasetId);
  app.setStageTab("plot");
  app.setXKey(null);
  app.setYKeys([s.yChannel]);
  seedCurveFit({ datasetId, model: s.model, p0: s.p0 });
  app.setCurveFitOpen(true);
}
