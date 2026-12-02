// A drawn Curve Fit across a row insert or delete (pass 24 U1).
//
// A saved fit follows its rows (store/recordedRangeShift): the parameters are unchanged and it still reads the same data
// rows, now at shifted positions. The drawn curve (`fitOverlay`) is row-indexed, so the edit used to clear it and the
// plot lost the curve until Fit was pressed again; undo restored it and redo dropped it. Here the curve moves with its
// rows instead (a delete drops the removed rows' values, an insert adds blank ones), so it stays drawn at the same x
// values with the same y. It is kept only while that is true:
//   * the fit recorded its rows (`fitSpec.rowIds`) and none of them was deleted (otherwise the fit is not replayed on
//     other rows, so no curve is drawn for it);
//   * the curve is a plain row-indexed one. A display curve (`full`, a large fit) indexes the fit's own rows, so it is
//     cleared by every insert or delete; it is never replayed on other rows, and the note below says so.
// A curve that cannot be kept because a fitted row was deleted is not replayed on other rows, and it no longer vanishes
// silently: `droppedCurveNote` is the reason shown in the status line (a display curve included), and the curve is
// remembered for the sheet BEFORE the edit, so undo (which puts the fitted rows back) draws it again.
// Undo and redo bring the curve of the sheet they restore back (store/rowEditOverlayMemory). Nothing here is persisted.

import type { FitOverlay } from "../lib/fitTypes";
import type { RowEdit } from "../lib/recordedRangeShift";
import type { Dataset } from "../lib/types";
import { clearOverlaysFor } from "./corrections";
import { isCurveFitOverlay, rememberCurveFitOverlay } from "./curveFitOverlay";
import { drawnWith } from "./rowEditOverlayMemory";
import type { AppState } from "./useApp";

const moved = (y: (number | null)[], edit: RowEdit): (number | null)[] => {
  if (edit.kind === "delete") return y.filter((_value, row) => !edit.deleted.has(row));
  const at = Math.min(edit.at, y.length);
  return [...y.slice(0, at), ...Array<null>(edit.count).fill(null), ...y.slice(at)];
};

/** The drawn curve after `edit` of `before`'s rows, or null when it cannot be kept (see the header). */
function followedCurve(o: FitOverlay | null, before: Dataset, edit: RowEdit): FitOverlay | null {
  const ids = before.fitSpec?.rowIds;
  if (!o || o.datasetId !== before.id || o.full || !ids || o.y.length !== before.data.time.length) return null;
  if (edit.kind === "delete" && ids.some((row) => edit.deleted.has(row))) return null;
  const next: FitOverlay = { ...o, y: moved(o.y, edit) };
  if (o.band) next.band = o.band.map((edge) => ({ ...edge, y: moved(edge.y, edit) }));
  return next;
}

/** Why a drawn Curve Fit was dropped by `edit`, or null when it was kept or none was drawn for this sheet. */
export function droppedCurveNote(was: FitOverlay | null, before: Dataset, edit: RowEdit): string | null {
  const ids = before.fitSpec?.rowIds;
  if (!was || was.datasetId !== before.id || !ids) return null;
  const head = `Curve Fit curve on "${before.name}" cleared: `;
  if (edit.kind === "delete" && ids.some((row) => edit.deleted.has(row))) return `${head}rows it fitted were deleted; fit again to redraw it (undo brings the rows and the curve back)`;
  // Only a display curve is dropped by an edit that spares its rows: a plain curve follows them (followedCurve).
  return was.full ? `${head}its display points were indexed by rows that just moved; the saved fit follows its rows (undo brings the curve back)` : null;
}

/** `clearOverlaysFor`, except that the Curve Fit's curve follows its rows. `before`: the worksheet as it was. */
export function overlaysAfterRowEdit(s: AppState, before: Dataset, edit: RowEdit): Partial<AppState> {
  const patch = clearOverlaysFor(s, before.id);
  const kept = followedCurve(s.fitOverlay, before, edit);
  if (!kept) return patch;
  if (isCurveFitOverlay(s.fitOverlay)) rememberCurveFitOverlay(kept); // its band toggle still owns the curve
  return { ...patch, fitOverlay: kept };
}

/** After the edit has been applied: pair the worksheet before and after with the curve each one drew. */
export function rememberRowEditCurves(before: Dataset, was: FitOverlay | null, after: AppState): void {
  const now = after.datasets.find((d) => d.id === before.id);
  if (!was || !now || now.data === before.data || was.datasetId !== before.id) return;
  drawnWith.set(before.data, was); // also when the edit dropped it: undo restores the rows it fitted
  if (after.fitOverlay && after.fitOverlay !== was) drawnWith.set(now.data, after.fitOverlay);
}
