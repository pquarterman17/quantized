// A date or a time of day is drawn on the LEFT Y axis only: Y2 and Y3+ have no calendar ticks, on screen or in the export
// (the left Y is `yTimeFlags`, lib/plotXTime.ts). A pick of such a column for one of them is refused with this reason.
import type { Dataset } from "./types";
import { timeKindAt } from "./plotXTime";

export const DATE_Y1_ONLY = "a date or a time of day is drawn on the left Y axis only";

/** True when column `ch` of `d` is a date or a time of day (the importers' flag, then the user's Format). */
export const isTimeColumn = (d: Dataset | null | undefined, ch: number): boolean => !!d && timeKindAt(d.data, d.columnProps, ch) != null;
