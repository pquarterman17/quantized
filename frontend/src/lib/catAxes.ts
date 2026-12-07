// Which Y axis of a drawn payload shows category levels (item 54, P6): Y1 `yCategories`, Y2 `y2Categories` (lib/catY2.ts), Y3 and further
// `extraCategories` by axis number (lib/catExtraY.ts). The readers that work in DATA units (the fit preview, the overlays, the slicer) ask
// here instead of looking at `yCategories` alone: a curve on a category axis holds positions 0, 1, 2 ..., not the column's values.

import type { PlotPayload } from "./plotdata";

type Levels = Pick<PlotPayload, "yCategories" | "y2Categories" | "extraCategories">;

/** The levels of the Y axis at index `axis` (0 = Y1, 1 = Y2, 2 = Y3 ...), or undefined when it is a plain numeric axis. */
export const yAxisLevels = (p: Levels, axis: number | undefined): string[] | undefined =>
  !axis ? p.yCategories : axis === 1 ? p.y2Categories : p.extraCategories?.[axis + 1];

/** True when `series` is drawn against a category Y axis. */
export const onCategoryAxis = (p: Levels, series: { axis?: number }): boolean => !!yAxisLevels(p, series.axis);

/** True when ANY Y axis of the payload shows levels. */
export const hasYCategories = (p: Levels): boolean => !!(p.yCategories || p.y2Categories || (p.extraCategories && Object.keys(p.extraCategories).length));
