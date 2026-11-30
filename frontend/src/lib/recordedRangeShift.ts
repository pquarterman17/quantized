// A saved result's recorded rows follow a row insert or delete exactly as a live range and a named range do
// (pass 23 U3 and U4). A recorded range is `{ x?, rows?, rowIds? }` (lib/analysisRangeRule `fitRangeRecord`): `rows` is
// a 0-based window, `rowIds` the picked source rows, `x` an X span that no row edit moves. Pure: no store, no React.
//
// Shrinking is the live range's rule (`shiftRangeForDelete`): a window loses the rows deleted inside it and keeps the
// survivors. When EVERY recorded row is gone there is nothing to replay on, so the record becomes `ROWS_MOVED`
// (`rows: [-1, -1]`, never a valid window). Fail closed in every release: this release reads it as "rows moved since this
// result was saved"; an older one refuses a window that starts below row 0 (`rowRangeRefusal`) instead of replaying.

import { shiftForDelete, shiftForInsert } from "./rowShift";
import { shiftRangeForDelete, shiftRangeForInsert } from "./rowRange";

/** The window a record carries once every row it read was deleted. */
export const ROWS_MOVED: readonly [number, number] = [-1, -1];

/** Why a refused replay stops (the screen and every replay say the same words). */
export const ROWS_MOVED_REASON = "its rows moved since this result was saved (the rows it read were deleted)";

export interface RecordedRows {
  x?: [number, number];
  rows?: [number, number];
  rowIds?: number[];
}

export type RowEdit = { kind: "insert"; at: number; count: number } | { kind: "delete"; deleted: ReadonlySet<number> };

/** Did every row of this record vanish (a window marked moved, or picked rows that were all deleted)? */
export const recordedRowsMoved = (rec: { rows?: unknown } | null | undefined): boolean =>
  Array.isArray(rec?.rows) && rec.rows.length === 2 && rec.rows[0] === -1 && rec.rows[1] === -1;

/** `rec` after `edit`, or the same object when the edit leaves it alone. Other keys of the record are kept as they are. */
export function shiftRecordedRows<T extends RecordedRows>(rec: T, edit: RowEdit): T {
  if (recordedRowsMoved(rec)) return rec;
  const win = rec.rows;
  const ids = Array.isArray(rec.rowIds) ? rec.rowIds : undefined;
  if (!win && !ids) return rec;
  let rows: [number, number] | undefined = win;
  let rowIds = ids;
  let gone = false;
  if (win) {
    const moved = edit.kind === "insert"
      ? shiftRangeForInsert({ from: win[0], to: win[1] }, edit.at, edit.count)
      : shiftRangeForDelete({ from: win[0], to: win[1] }, edit.deleted);
    if (moved.was !== undefined) gone = true;
    else rows = [moved.from, moved.to];
  }
  if (ids) {
    rowIds = edit.kind === "insert" ? shiftForInsert(ids, edit.at, edit.count) : shiftForDelete(ids, edit.deleted);
    if (rowIds.length === 0) gone = true;
  }
  if (gone) {
    const { rowIds: _picked, ...rest } = rec;
    return { ...rest, rows: [ROWS_MOVED[0], ROWS_MOVED[1]] } as T;
  }
  const winSame = !win || (rows![0] === win[0] && rows![1] === win[1]);
  const idsSame = !ids || (rowIds!.length === ids.length && rowIds!.every((r, i) => r === ids[i]));
  if (winSame && idsSame) return rec;
  return { ...rec, ...(rows ? { rows } : {}), ...(rowIds ? { rowIds } : {}) };
}
