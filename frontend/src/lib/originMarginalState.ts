// An imported Origin scatter-with-marginal-histograms page (io/origin_project/opju_marginal.py,
// `plotType` "marginal") as the Stat Stage's marginal plot: the Y column is the value pick, the X
// column the first extra column (`histCols`; the dataset's own X when the curve plots it), the
// strips are histograms. Pure; `figureStatState` calls it.
import type { StatPicks } from "./plotviewSanitize";
import { statColRefs } from "./statPicks";
import type { OriginFigure } from "./originFigureTypes";
import type { Dataset, OriginCurve } from "./types";

export function marginalStatState(
  curve: OriginCurve,
  ds: Dataset,
  letters: readonly string[],
  xName: string,
  fig?: Pick<OriginFigure, "bin_x" | "bin_y" | "marginal_strip">,
): { statMode?: true; statPicks?: StatPicks } {
  const value = letters.indexOf(curve.y);
  if (value < 0) return {};
  const x = curve.x === xName ? -1 : letters.indexOf(curve.x);
  if ((x < 0 && curve.x !== xName) || x === value) return {}; // an X the book does not hold: not opened
  const cols = { group: null, group2: null, value, facet: null, color: null };
  // the file's decoded bins (F-160): both strips or neither, so the plot is never half Origin's and half the named rule
  const box = fig?.marginal_strip === "box";
  // box strips: Origin's own quartile rule, the averaging EDF (F-603), which the specimen's quartiles equal (F-894)
  const bins = box ? { dist2Extra: { boxQuantile: "avg" as const } }
    : fig?.bin_x && fig.bin_y ? { dist2Extra: { binX: fig.bin_x, binY: fig.bin_y } } : {};
  return {
    statMode: true,
    statPicks: { mode: "marginal", marginal: box ? "box" : "histogram", ...(x >= 0 ? { histCols: [x] } : {}), ...bins, cols: statColRefs(ds, cols) },
  };
}
