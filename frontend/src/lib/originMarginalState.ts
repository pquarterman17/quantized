// An imported Origin scatter-with-marginal-histograms page (io/origin_project/opju_marginal.py,
// `plotType` "marginal") as the Stat Stage's marginal plot: the Y column is the value pick, the X
// column the first extra column (`histCols`; the dataset's own X when the curve plots it), the
// strips are histograms. Pure; `figureStatState` calls it.
import type { StatPicks } from "./plotviewSanitize";
import { statColRefs } from "./statPicks";
import type { Dataset, OriginCurve } from "./types";

export function marginalStatState(
  curve: OriginCurve,
  ds: Dataset,
  letters: readonly string[],
  xName: string,
): { statMode?: true; statPicks?: StatPicks } {
  const value = letters.indexOf(curve.y);
  if (value < 0) return {};
  const x = curve.x === xName ? -1 : letters.indexOf(curve.x);
  if ((x < 0 && curve.x !== xName) || x === value) return {}; // an X the book does not hold: not opened
  const cols = { group: null, group2: null, value, facet: null, color: null };
  return {
    statMode: true,
    statPicks: { mode: "marginal", marginal: "histogram", ...(x >= 0 ? { histCols: [x] } : {}), cols: statColRefs(ds, cols) },
  };
}
