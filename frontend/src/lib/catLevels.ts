// The levels a category axis shows (item 54, P6): the ONE resolver the canvas (`lib/plotdata.ts` maps the column to ordinal
// positions 0, 1, 2 ...) and the export request (`x_cat` / `y_cat`, `lib/figureSpec.ts`) both read, so the two pictures agree.
// A text column shows its level table in the column's level order; a numeric column picked as Category shows its distinct values
// ascending, or in the column's own level order when it has one. An unused level and a missing value are not drawn; a label is the
// level's own text (a level text that is a number stays text). More than `MAX_CATEGORIES` levels, or several text columns on one
// axis (their codes mean different texts), are refused (the reasons, for the popup: lib/catRefusal.ts).

import { categoryLevels, resolveCategoryLabels } from "./barlayout";
import { columnOf, isCategoricalChannel, levelsOf } from "./categorical";
import type { DataStruct } from "./types";

export const MAX_CATEGORIES = 200;
export interface CatLevels { levels: number[]; labels: string[] }

/** The levels (codes or values, in axis order) and their labels, or null (`catRefusal`). */
export function catLevels(data: DataStruct, cols: readonly number[], forced: boolean): CatLevels | null {
  const text = cols.some((c) => isCategoricalChannel(data, c));
  if (!cols.length || (text ? cols.length > 1 : !forced)) return null;
  const levels = cols.length === 1 ? categoryLevels(data, cols[0]) : levelsOf(cols.flatMap((c) => [...columnOf(data, c)]));
  return levels.length && levels.length <= MAX_CATEGORIES ? { levels, labels: resolveCategoryLabels(data, cols[0], levels) } : null;
}
