// An imported Origin scatter-with-marginal-histograms page (io/origin_project/opju_marginal.py,
// `plotType` "marginal") as the Stat Stage's marginal plot: the Y column is the value pick, the X
// column the first extra column (`histCols`; the dataset's own X when the curve plots it), the
// strips are histograms. Pure; `figureStatState` calls it.
import type { StatPicks } from "./plotviewSanitize";
import type { Dist2Extra } from "./statDist2Extra";
import { statColRefs } from "./statPicks";
import type { OriginFigure } from "./originFigureTypes";
import type { Dataset, OriginCurve } from "./types";

export function marginalStatState(
  curve: OriginCurve,
  ds: Dataset,
  letters: readonly string[],
  xName: string,
  fig?: Pick<OriginFigure, "bin_x" | "bin_y" | "marginal_strip" | "marginal_strip_right">,
): { statMode?: true; statPicks?: StatPicks } {
  const value = letters.indexOf(curve.y);
  if (value < 0) return {};
  const x = curve.x === xName ? -1 : letters.indexOf(curve.x);
  if ((x < 0 && curve.x !== xName) || x === value) return {}; // an X the book does not hold: not opened
  const cols = { group: null, group2: null, value, facet: null, color: null };
  // each strip's own kind (F-899); the top strip's is the plot's `marginal` pick, the right one only differs when the page says so
  const top = fig?.marginal_strip === "box" ? "box" : "histogram";
  const right = fig?.marginal_strip_right ?? top;
  // the file's decoded bins (F-160): every histogram strip or none, so the plot is never half Origin's and half the named rule
  const binned = (top !== "histogram" || !!fig?.bin_x) && (right !== "histogram" || !!fig?.bin_y);
  const extra: Dist2Extra = {
    // box strips: Origin's own quartile rule, the averaging EDF (F-603), which the specimen's quartiles equal (F-894)
    ...(top === "box" || right === "box" ? { boxQuantile: "avg" as const } : {}),
    ...(right !== top ? { kindRight: right } : {}),
    ...(binned && top === "histogram" && fig?.bin_x ? { binX: fig.bin_x } : {}),
    ...(binned && right === "histogram" && fig?.bin_y ? { binY: fig.bin_y } : {}),
  };
  return {
    statMode: true,
    statPicks: { mode: "marginal", marginal: top, ...(x >= 0 ? { histCols: [x] } : {}), ...(Object.keys(extra).length ? { dist2Extra: extra } : {}), cols: statColRefs(ds, cols) },
  };
}
