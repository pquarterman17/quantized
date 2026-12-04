// Set a saved fit's recalculation mode (lib/fitRecalcMode.ts): ONE undo step. Never takes the fit out of the stale list (it is frozen);
// Automatic on a fit that is already out of date refits it now. A fit that leaves Never was not watched meanwhile: it counts as out of date. LAZY, reached from components/workshops/analysisresults/FitRecalcSelect.tsx.

import { markStale } from "../lib/recalc";
import { useApp } from "./useApp";

export function setFitRecalc(datasetId: string, mode: "auto" | "manual" | "off"): void {
  const s = useApp.getState();
  const d = s.datasets.find((x) => x.id === datasetId);
  if (!d?.fitSpec || d.fitSpec.recalc === mode) return;
  s.recordHistory("set fit recalculation");
  useApp.setState({
    datasets: s.datasets.map((x) => (x.id === datasetId && x.fitSpec ? { ...x, fitSpec: { ...x.fitSpec, recalc: mode } } : x)),
    staleFits: mode === "off" ? s.staleFits.filter((id) => id !== datasetId) : d.fitSpec.recalc === "off" ? markStale(s.staleFits, [datasetId]) : s.staleFits,
  });
  if (mode === "auto" && useApp.getState().staleFits.includes(datasetId)) void useApp.getState().recalcNow({ auto: true });
}
