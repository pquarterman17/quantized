// A date, a time of day and numbers do not share a Y axis: any Y axis (Y1, Y2, Y3+) draws one of the three, read from its curves
// (`yAxisTime`, lib/plotXTime.ts). A pick that would mix them is refused with this reason.
import type { Dataset } from "./types";
import { timeKindAt } from "./plotXTime";

export const DATE_MIXED = "a date, a time of day and numbers do not share a Y axis";

/** Column `ch` of `d` as a Y axis reads it: `"date"`, `"time"` (the importers' flag, then the user's Format) or null for numbers. */
export const yColumnKind = (d: Dataset | null | undefined, ch: number): "date" | "time" | null => (d ? timeKindAt(d.data, d.columnProps, ch) : null);

/** True when column `ch` may join the columns `members` on one Y axis: every one of the same kind. */
export const joinsYAxis = (d: Dataset | null | undefined, ch: number, members: readonly number[]): boolean => members.every((m) => yColumnKind(d, m) === yColumnKind(d, ch));
