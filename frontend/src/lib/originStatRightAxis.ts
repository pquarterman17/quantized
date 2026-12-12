// An Origin box / violin page whose plots are drawn against the layer's right-hand Y (`OriginFigure.stat_right_y` with the
// axis's own range `stat_right_y_range`, F-965 / F-970) as the Stat Stage's right axis picks (`lib/statRightAxis`, F-967):
// the right-hand columns (as the dataset's channel indices), the span and step, and the layer's right title. Both facts must
// be present (the importer reads a page with one only as refused) and every right-hand column must be a column of the
// dataset: a layer this cannot place whole is left on one axis, never half drawn. Pure; `figureStatState` calls it.

import type { OriginFigure } from "./originFigureTypes";
import { cleanRightAxis, type RightAxisPicks } from "./statRightAxis";

type RightFig = Pick<OriginFigure, "stat_right_y" | "stat_right_y_range" | "y2_title" | "y2_title_hidden">;

export function rightAxisSeed(fig: RightFig, mode: string, letters: readonly string[]): RightAxisPicks {
  const cols = fig.stat_right_y;
  const range = fig.stat_right_y_range;
  if ((mode !== "box" && mode !== "violin") || !cols || !range || cols.right.length === 0) return {};
  const idx = cols.right.map((l) => letters.indexOf(l));
  if (idx.some((i) => i < 0)) return {};
  const title = !fig.y2_title_hidden && fig.y2_title ? fig.y2_title : undefined;
  return cleanRightAxis({ rightCols: idx, rightRange: [range.from, range.to], rightStep: range.step, ...(title ? { rightTitle: title } : {}) });
}
