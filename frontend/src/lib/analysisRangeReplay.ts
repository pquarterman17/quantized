// Replaying the subset range a saved analysis result was made over (Baseline, Curve measurements,
// the Peak analyzer: "Open in <tool>" on a committed result). The result records
// `fitRangeRecord(item)` beside its settings; the replay is refused, with the reason, when it no
// longer fits the worksheet, and is never widened to the whole data. Pure: no store, no React.

import type { AnalysisSelectionItem } from "./analysisSelection";
import { fitRangeShapeRefusal, tooFewPoints } from "./analysisRangeRule";
import { analysisSubsetRows } from "./rangeColumnWrite";
import type { Dataset } from "./types";

export type RecordedRange = { x?: [number, number]; rows?: [number, number] };

export type RangeReplay =
  | { ok: true; patch: Pick<AnalysisSelectionItem, "range" | "rowRange" | "rowIds"> }
  | { ok: false; reason: string };

/** What a tool names its range and the fewest points it reads ("baseline range", 3). */
export interface RangeWords {
  noun: string;
  min: number;
}

/** Read a recorded `{ x?, rows? }` back out of a result's settings (anything else: no range). */
export function recordedRange(value: unknown): RecordedRange | null {
  if (!value || typeof value !== "object") return null;
  const pair = (v: unknown): [number, number] | undefined =>
    Array.isArray(v) && v.length === 2 && v.every((n) => typeof n === "number" && Number.isFinite(n)) ? [v[0], v[1]] : undefined;
  const { x, rows } = value as { x?: unknown; rows?: unknown };
  const out: RecordedRange = { ...(pair(x) ? { x: pair(x) } : {}), ...(pair(rows) ? { rows: pair(rows) } : {}) };
  return out.x || out.rows ? out : null;
}

/** The range to reopen a tool on for `recorded` over `ds`, or why it cannot be replayed.
 *  `xKey`: the X column the rerun reads. */
export function analysisRangeReplay(ds: Dataset, recorded: RecordedRange, xKey: number | null, words: RangeWords): RangeReplay {
  const range = recorded.x ? { lo: recorded.x[0], hi: recorded.x[1], source: "typed" as const } : null;
  const rowRange = recorded.rows ? { from: recorded.rows[0], to: recorded.rows[1] } : null;
  const no = (why: string): RangeReplay => ({ ok: false, reason: `The saved ${words.noun} cannot be replayed: ${why}` });
  const shape = fitRangeShapeRefusal({ range, rowRange }, ds.data.time.length, words.noun);
  if (shape) return no(shape);
  const points = analysisSubsetRows(ds, { rowIds: null, range, rowRange, xKey }).length;
  const few = tooFewPoints(points, words.min, words.noun, "points");
  return few ? no(few) : { ok: true, patch: { range, rowRange, rowIds: null } };
}
