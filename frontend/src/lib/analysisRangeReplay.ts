// Replaying the subset range a saved analysis result was made over (Baseline, Curve measurements,
// the Peak analyzer: "Open in <tool>" on a committed result). The result records
// `fitRangeRecord(item)` beside its settings; the replay is refused, with the reason, when it no
// longer fits the worksheet, and is never widened to the whole data. Pure: no store, no React.

import type { AnalysisSelectionItem } from "./analysisSelection";
import { fitRangeShapeRefusal, tooFewPoints } from "./analysisRangeRule";
import { ROWS_MOVED_REASON, recordedRowsMoved } from "./recordedRangeShift";
import { analysisSubsetRows } from "./rangeColumnWrite";
import type { Dataset } from "./types";

export type RecordedRange = {
  x?: [number, number];
  rows?: [number, number];
  /** Picked worksheet rows (0-based source rows): a replay reads exactly these. */
  rowIds?: number[];
  /** The record held picked rows that could not be read: the replay refuses rather than widen. */
  unreadable?: true;
  /** Every row the result read was deleted since (lib/recordedRangeShift): the replay refuses. */
  moved?: true;
};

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
  const { x, rows, rowIds } = value as { x?: unknown; rows?: unknown; rowIds?: unknown };
  const ids = Array.isArray(rowIds) && rowIds.length > 0 && rowIds.every((n) => Number.isInteger(n) && n >= 0) ? [...(rowIds as number[])].sort((a, b) => a - b) : undefined;
  const out: RecordedRange = {
    ...(pair(x) ? { x: pair(x) } : {}), ...(pair(rows) ? { rows: pair(rows) } : {}), ...(ids ? { rowIds: ids } : {}),
    ...(rowIds !== undefined && !ids ? { unreadable: true as const } : {}),
    ...(recordedRowsMoved({ rows }) ? { moved: true as const } : {}),
  };
  return out.x || out.rows || out.rowIds || out.unreadable ? out : null;
}

/** The range to reopen a tool on for `recorded` over `ds`, or why it cannot be replayed.
 *  `xKey`: the X column the rerun reads. */
export function analysisRangeReplay(ds: Dataset, recorded: RecordedRange, xKey: number | null, words: RangeWords): RangeReplay {
  const range = recorded.x ? { lo: recorded.x[0], hi: recorded.x[1], source: "typed" as const } : null;
  const rowRange = recorded.rows ? { from: recorded.rows[0], to: recorded.rows[1] } : null;
  const no = (why: string): RangeReplay => ({ ok: false, reason: `The saved ${words.noun} cannot be replayed: ${why}` });
  if (recorded.unreadable) return no("its picked rows could not be read.");
  if (recorded.moved) return no(`${ROWS_MOVED_REASON}.`);
  const shape = fitRangeShapeRefusal({ range, rowRange }, ds.data.time.length, words.noun);
  if (shape) return no(shape);
  const rowIds = recorded.rowIds ?? null;
  const offSheet = rowIds?.find((row) => row >= ds.data.time.length);
  if (offSheet !== undefined) return no(`the picked row ${offSheet + 1} is not on the worksheet (${ds.data.time.length.toLocaleString()} rows).`);
  const points = analysisSubsetRows(ds, { rowIds, range, rowRange, xKey }).length;
  const few = tooFewPoints(points, words.min, words.noun, "points");
  return few ? no(few) : { ok: true, patch: { range, rowRange, rowIds } };
}
