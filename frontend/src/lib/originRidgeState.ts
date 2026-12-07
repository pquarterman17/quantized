// An imported Origin ridgeline page's decoded styling (io/origin_project/opju_ridgeline_style.py,
// `OriginFigure.ridge`) as Stat Stage picks: the overlap, and the legend / per-ridge colours / x title
// the stage already offers (`StatPicks.dist2Extra`). Absent or malformed fields map to nothing, so the
// stage's own defaults stand. Pure; `figureStatState` calls it.
import type { StatPicks } from "./plotviewSanitize";
import { cleanDist2Extra, MAX_RIDGE_COLORS } from "./statDist2Extra";
import type { OriginFigure } from "./originFigureTypes";

export function ridgeStyle(fig: Pick<OriginFigure, "ridge">): Pick<StatPicks, "ridgeOverlap" | "dist2Extra"> {
  const r = fig.ridge;
  if (!r) return {};
  const colors = Array.isArray(r.colors) && r.colors.length <= MAX_RIDGE_COLORS ? r.colors : undefined;
  const extra = cleanDist2Extra({ ridgeColors: colors, ridgeLegend: r.legend, ridgeTitle: r.title });
  const overlap = typeof r.overlap === "number" && r.overlap > 0 ? { ridgeOverlap: r.overlap } : {};
  return { ...overlap, ...(Object.keys(extra).length ? { dist2Extra: extra } : {}) };
}
