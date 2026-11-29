// Replaying the subset range a saved Baseline result was estimated over ("Open in Baseline" on
// a committed baseline-subtract output). The result records `fitRangeRecord(item)` beside its
// settings; the replay is refused, with the reason, when it no longer fits the worksheet, and
// is never widened to the whole data. Pure: no store, no React.

import type { AnalysisSelectionItem } from "./analysisSelection";
import { fitRangeShapeRefusal, tooFewPoints } from "./analysisRangeRule";
import { analysisSubsetRows } from "./rangeColumnWrite";
import type { Dataset } from "./types";

/** The fewest points the baseline methods read. */
export const MIN_BASELINE_POINTS = 3;
export const BASELINE_RANGE_NOUN = "baseline range";

export type RecordedRange = { x?: [number, number]; rows?: [number, number] };

export type BaselineRangeReplay =
  | { ok: true; patch: Pick<AnalysisSelectionItem, "range" | "rowRange" | "rowIds"> }
  | { ok: false; reason: string };

/** Read a recorded `{ x?, rows? }` back out of a result's settings (anything else: no range). */
export function recordedRange(value: unknown): RecordedRange | null {
  if (!value || typeof value !== "object") return null;
  const pair = (v: unknown): [number, number] | undefined =>
    Array.isArray(v) && v.length === 2 && v.every((n) => typeof n === "number" && Number.isFinite(n)) ? [v[0], v[1]] : undefined;
  const { x, rows } = value as { x?: unknown; rows?: unknown };
  const out: RecordedRange = { ...(pair(x) ? { x: pair(x) } : {}), ...(pair(rows) ? { rows: pair(rows) } : {}) };
  return out.x || out.rows ? out : null;
}

/** The range to reopen Baseline on for `recorded` over `ds`, or why it cannot be replayed.
 *  `xKey`: the X column the rerun reads. */
export function baselineRangeReplay(ds: Dataset, recorded: RecordedRange, xKey: number | null): BaselineRangeReplay {
  const range = recorded.x ? { lo: recorded.x[0], hi: recorded.x[1], source: "typed" as const } : null;
  const rowRange = recorded.rows ? { from: recorded.rows[0], to: recorded.rows[1] } : null;
  const no = (why: string): BaselineRangeReplay => ({ ok: false, reason: `The saved baseline range cannot be replayed: ${why}` });
  const shape = fitRangeShapeRefusal({ range, rowRange }, ds.data.time.length, BASELINE_RANGE_NOUN);
  if (shape) return no(shape);
  const points = analysisSubsetRows(ds, { rowIds: null, range, rowRange, xKey }).length;
  const few = tooFewPoints(points, MIN_BASELINE_POINTS, BASELINE_RANGE_NOUN, "points");
  return few ? no(few) : { ok: true, patch: { range, rowRange, rowIds: null } };
}
