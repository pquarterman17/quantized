// Why a column cannot be a category axis (the popup says it; lib/catLevels.ts is the resolver that refuses) and which columns an axis shows.
// Lazy: only the Axis popup reads it.

import { categoryLevels } from "./barlayout";
import { columnOf, isCategoricalChannel, levelsOf } from "./categorical";
import { MAX_CATEGORIES } from "./catLevels";
import type { DataStruct } from "./types";

/** Why `cols` (channels; -1 = the sheet's X) cannot be a category axis, or null. `forced`: the user picked Category. */
export function catRefusal(data: DataStruct, cols: readonly number[], forced: boolean): string | null {
  if (!cols.length) return "There is no column on this axis.";
  const text = cols.some((c) => isCategoricalChannel(data, c));
  if (text && cols.length > 1) return "A category axis shows the levels of one text column: several text columns on it have codes that mean different texts.";
  if (!text && !forced) return "The column is numeric.";
  const n = cols.length === 1 ? categoryLevels(data, cols[0]).length : levelsOf(cols.flatMap((c) => [...columnOf(data, c)])).length;
  return n === 0 ? "The column holds no values." : n > MAX_CATEGORIES ? `A category axis shows at most ${MAX_CATEGORIES} levels; this column has ${n}.` : null;
}

/** The columns an axis of a plot shows (-1 = the sheet's X): X is the plotted X column, the left Y its curves not on Y2, Y2 its own. */
export function axisColumns(view: { xKey: number | null; yKeys: readonly number[] | null; y2Keys: readonly number[] | null }, axis: "x" | "y" | "y2", all: readonly number[]): number[] {
  if (axis === "y2") return [...(view.y2Keys ?? [])];
  return axis === "x" ? [view.xKey ?? -1] : (view.yKeys ?? all).filter((c) => !view.y2Keys?.includes(c));
}
