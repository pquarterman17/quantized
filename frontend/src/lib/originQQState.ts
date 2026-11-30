// An imported Origin normal Q-Q page (io/origin_project/opju_qq.py, `plotType` "qq") as the Stat Stage's
// Q-Q plot: the curve's column is the value pick, the distribution is the normal, and `figure.qq` is the
// option set that draws Origin's page (sample on X, the mean-and-SD line, the normal-theory band at the
// file's level). Pure; `figureStatState` calls it.
import type { StatPicks } from "./plotviewSanitize";
import { statColRefs } from "./statPicks";
import { cleanQQOpts } from "./statQQOpts";
import type { OriginFigure } from "./originFigureTypes";
import type { Dataset, OriginCurve } from "./types";

export function qqStatState(
  curve: OriginCurve,
  ds: Dataset,
  letters: readonly string[],
  fig: Pick<OriginFigure, "qq">,
): { statMode?: true; statPicks?: StatPicks } {
  const value = letters.indexOf(curve.y);
  if (value < 0) return {}; // a column the book does not hold: not opened
  const qq = cleanQQOpts(fig.qq);
  const cols = { group: null, group2: null, value, facet: null, color: null };
  return {
    statMode: true,
    statPicks: { mode: "qq", dist: "norm", ...(qq ? { dist2Extra: { qq } } : {}), cols: statColRefs(ds, cols) },
  };
}
