// The strip plot's points with a look (plan item 53, S35): the wire object of every group (`lib/statModeLookWire`: shape, size in points, fill,
// edge, opacity) that the screen painter (`statBoxLookPaint.paintLookedPoints`) and the export (`calc/figure_box_look.scatter_looked`) share.

import { resolveToHex } from "../../lib/color";
import { glyphColor } from "../../lib/statColor";
import { isOutlier, type ResolvedStatMarks, type StatPointsMode } from "../../lib/statMarks";
import { stripLooksWire, type StripLookWire } from "../../lib/statModeLookWire";
import { boxStatsClient, type BoxStat } from "../../lib/statstage";
import type { BoxPointsGroup, StatDrawData } from "./statRender";

export function stripLooksOf(d: Extract<StatDrawData, { mode: "strip" }>, m: ResolvedStatMarks): (StripLookWire | null)[] | undefined {
  if (!m.modeLooks) return undefined;
  const bases = d.points.map((_, i) => resolveToHex(glyphColor(d.colorLevels, i)) ?? "#000000");
  return stripLooksWire(m.modeLooks, d.points.map((g) => g.label), bases, m.jitterWidth);
}

/** The points of `g` the plot's Points setting shows (all, or the outliers outside the box's whiskers). */
export function stripShown(g: BoxPointsGroup, b: Pick<BoxStat, "whislo" | "whishi"> | undefined, which: StatPointsMode): BoxPointsGroup {
  if (which !== "outliers") return g;
  const f = b ?? boxStatsClient(g.points.map((p) => p.value));
  return { ...g, points: g.points.filter((p) => isOutlier(p.value, f)) };
}
