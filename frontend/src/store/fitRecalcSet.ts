// Set a saved fit's recalculation mode (lib/fitRecalcMode.ts): ONE undo step. Never takes the fit out of the stale list (it is frozen);
// Automatic on a fit that is already out of date refits it now. LAZY, reached from components/workshops/analysisresults/FitRecalcSelect.tsx.

import { useApp } from "./useApp";

export function setFitRecalc(datasetId: string, mode: "auto" | "manual" | "off"): void {
  const s = useApp.getState();
  const d = s.datasets.find((x) => x.id === datasetId);
  if (!d?.fitSpec || d.fitSpec.recalc === mode) return;
  s.recordHistory("set fit recalculation");
  useApp.setState({
    datasets: s.datasets.map((x) => (x.id === datasetId && x.fitSpec ? { ...x, fitSpec: { ...x.fitSpec, recalc: mode } } : x)),
    ...(mode === "off" ? { staleFits: s.staleFits.filter((id) => id !== datasetId) } : {}),
  });
  if (mode === "auto" && s.staleFits.includes(datasetId)) void useApp.getState().recalcNow({ auto: true });
}
