// Cell notes and cell formulas across a re-import (ROW_RANGE_CONTRACT 7.1): positions, so they are kept only when the
// shape is unchanged (rows added after untouched ones count as unchanged: `shapeChanged` in store/reimport.ts) and
// otherwise dropped and COUNTED, never silently. Kept out of store/reimport.ts, which sits at its size ceiling.

import { CELL_FORMULAS_KEY, CELL_NOTES_KEY } from "./rowSidecars";
import type { DataStruct } from "./types";

const KEYS = [CELL_NOTES_KEY, CELL_FORMULAS_KEY];
const countOf = (v: unknown): number => Object.values(Object(v)).reduce<number>((n, rows) => n + Object.keys(Object(rows)).length, 0);

/** `fresh` (the re-read data) carrying the notes and cell formulas of `prev` when the shape is unchanged, and how many were
 *  dropped when it was not. Whatever the fresh data itself held under those keys is stale and never replaces the user's.
 *  (The formulas recalculate over the fresh numbers in the merge that follows.) */
export function carryReimportNotes(prev: DataStruct, fresh: DataStruct, shapeChanged: boolean): { data: DataStruct; dropped: number } {
  const had = KEYS.filter((k) => prev.metadata[k]);
  if (!had.length) return { data: fresh, dropped: 0 };
  const metadata = Object.fromEntries(Object.entries(fresh.metadata).filter(([k]) => !KEYS.includes(k)));
  if (!shapeChanged) for (const k of had) metadata[k] = prev.metadata[k];
  return { data: { ...fresh, metadata }, dropped: shapeChanged ? had.reduce((n, k) => n + countOf(prev.metadata[k]), 0) : 0 };
}

/** The sentence for a re-import that dropped `n` notes or cell formulas (a toast, and the end of the status line). */
export function droppedNotesText(n: number): string {
  return `${n} cell note${n === 1 ? " or formula was" : "s or formulas were"} dropped because the shape changed (Undo restores ${n === 1 ? "it" : "them"})`;
}
