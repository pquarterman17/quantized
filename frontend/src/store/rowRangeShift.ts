// Row ranges follow row edits (ROW_RANGE_CONTRACT 3.2). A range is positions, so
// insert and delete remap it exactly as they remap `excludedRows` (lib/rowRange
// over lib/rowShift); sort and Move rows leave it alone and say so. Two things
// hold a range: the transient analysis selection, and (R2) a plot VIEW, the
// focused window's live one and every other window's document. This is the one
// place that has to hear about a row operation. The callers record their own undo
// step first, and its snapshot holds the views (`snapshotView`, `plotWindows`),
// so one undo restores the data and the windows together.

import { markNamedRangesRowsStale, shiftNamedRangesForDelete, shiftNamedRangesForInsert, type NamedRange } from "../lib/namedRanges";
import { rowRangeLabel, shiftRangeForDelete, shiftRangeForInsert, type RowRange } from "../lib/rowRange";
import { formulaExtension } from "../lib/formulaExt";
import type { AnalysisSelection } from "../lib/analysisSelection";
import { useAnalysisSelection } from "./analysisSelection";
import { trackRangesForUndo } from "./rangeUndo";
import { shiftRecordedRanges } from "./recordedRangeShift";
import { curveRowsCount, mapCurveRows } from "./curveRowsShift";
import { mapPanelRanges, panelRangeCount } from "./panelRowRangeShift";
import { useApp } from "./useApp";
import { plotWindowDatasetId, plotWindowView, syncPlotWindow } from "./windowDocuments";

type Shift = (range: RowRange) => RowRange;

/** Every plot view of `datasetId` that holds a range: the focused live one, then
 *  the other windows'. A window whose rows were all deleted loses the range (a
 *  display preference: one undo restores it), and the status line says so. */
function mapPlotRanges(datasetId: string, shift: Shift, said: (lost: string[]) => string = (lost) => `${lost.join(", ")} no longer exist${lost.length === 1 ? "s" : ""}: the plot row range was cleared`): void {
  const app = useApp.getState();
  const settle = (range: RowRange): RowRange | undefined => {
    const next = shift(range);
    return next.was === undefined ? next : undefined;
  };
  const lost: string[] = [];
  const track = (range: RowRange): RowRange | undefined => {
    if (range.named) return range; // a named link follows its named range (store/rangeLinkSync), which this same edit shifted
    const next = settle(range);
    if (!next) lost.push(rowRangeLabel(range));
    return next;
  };
  const hasLive = app.activeId === datasetId && !!app.rowRange;
  const live = hasLive ? track(app.rowRange!) : undefined;
  const windows = app.plotWindows.map((w) => {
    if (w.kind !== "plot" || w.id === app.focusedWindowId || plotWindowDatasetId(w) !== datasetId) return w;
    const view = plotWindowView(w);
    return view.rowRange ? syncPlotWindow(w, { ...view, rowRange: track(view.rowRange) }) : w;
  });
  if (!hasLive && windows.every((w, i) => w === app.plotWindows[i])) return;
  useApp.setState({ ...(hasLive ? { rowRange: live } : {}), plotWindows: windows });
  if (lost.length) app.setStatus(said(lost));
}

function plotRangeCount(datasetId: string): number {
  const app = useApp.getState();
  // A named link is counted once, as the named range itself (rowRangeOrderNote), not again as the plot holding it.
  const others = app.plotWindows.filter((w) => w.kind === "plot" && w.id !== app.focusedWindowId && plotWindowDatasetId(w) === datasetId && plotWindowView(w).rowRange && !plotWindowView(w).rowRange!.named).length;
  return others + (app.activeId === datasetId && app.rowRange && !app.rowRange.named ? 1 : 0);
}

function mapRanges(datasetId: string, shift: (range: RowRange) => ReturnType<typeof shiftRangeForInsert>): void {
  const { selection, toolId, offeredRanges, parked } = useAnalysisSelection.getState();
  // A range offered back ("Use it") is by position too: it follows the edit, or is no longer offered.
  const offered = offeredRanges[datasetId];
  if (offered && !offered.named) useAnalysisSelection.setState({ offeredRanges: { ...offeredRanges, [datasetId]: shift(offered) } });
  // A named link is not shifted here: it follows its named range, which the same edit shifted (store/rangeLinkSync).
  const move = (held: AnalysisSelection): AnalysisSelection => held.items.some((item) => item.datasetId === datasetId && item.rowRange && !item.rowRange.named)
    ? { ...held, items: held.items.map((item) => item.datasetId === datasetId && item.rowRange && !item.rowRange.named ? { ...item, rowRange: shift(item.rowRange) } : item) }
    : held;
  // Every slot follows the edit: the owner's AND each parked tool's own (each analysis keeps its own range).
  const owner = selection && toolId !== null ? move(selection) : selection;
  const slots = Object.fromEntries(Object.entries(parked).map(([id, held]) => [id, move(held)]));
  if (owner === selection && Object.keys(slots).every((id) => slots[id] === parked[id])) return;
  useAnalysisSelection.setState({ selection: owner, parked: slots });
}

/** Every analysis input that holds a worksheet-position range on `datasetId`: the owner's slot and each parked one. */
function ranges(datasetId: string) {
  const { selection, parked } = useAnalysisSelection.getState();
  return [selection, ...Object.values(parked)].flatMap((held) => held?.items ?? []).filter((item) => item.datasetId === datasetId && item.rowRange && !item.rowRange.named);
}

/** Named ranges (R4a) are positions too: they follow the edit inside the caller's own undo step (its snapshot holds
 *  `namedRanges`). A range whose rows were all deleted is kept, flagged, never widened. */
function shiftNamedRanges(next: (ranges: NamedRange[]) => NamedRange[]): void {
  const before = useApp.getState().namedRanges;
  const after = next(before);
  if (after === before) return;
  // The formulas reading a moved range are re-evaluated against its new rows in the same update.
  useApp.setState((s) => ({ namedRanges: after, datasets: formulaExtension()?.refreshRangeReaders(s.datasets, after) ?? s.datasets }));
}

/** The sheet's rows were REPLACED rather than edited (a trim, a re-derive, a re-import that changed the row count): a
 *  named range's positions have lost their meaning, so each row-limited one on it is flagged stale (never widened, never
 *  guessed at; ROW_RANGE_CONTRACT 5.4) and its readers refuse until the user keeps or removes the limit. `whole`: the
 *  columns were replaced too, so the unlimited ranges are flagged as well. */
export function markRowsReplaced(datasetId: string, rowsChanged: boolean, whole = false): void {
  if (!rowsChanged) return;
  shiftNamedRanges((r) => markNamedRangesRowsStale(r, datasetId, whole));
  // A plot window is positions too: it no longer means the same rows, so it is cleared (never left showing other rows,
  // never widened silently) and the status line says why. It follows the caller's own undo step (its snapshot holds the views).
  // One re-import can clear BOTH a plot window and a panel window: each note is appended to what the status line says at that
  // moment (the caller's own status, then the panel's note), so neither replaces the other.
  const said = (note: string): string => {
    const status = useApp.getState().status;
    return status ? `${status}; ${note}` : note;
  };
  mapPanelRanges(datasetId, () => ({ from: 0, to: -1, was: "" }), (lost) => said(`The panel row range (${lost.join(", ")}) was cleared: the worksheet's rows were replaced`));
  mapCurveRows(datasetId, () => ({ from: 0, to: -1, was: "" }), (lost) => said(`The curve's own rows (${lost.join(", ")}) were cleared: the worksheet's rows were replaced`));
  mapPlotRanges(datasetId, () => ({ from: 0, to: -1, was: "" }), (lost) => said(`The plot row range (${lost.join(", ")}) was cleared: the worksheet's rows were replaced, so it no longer means the same rows.`));
}

export function shiftRowRangesForInsert(datasetId: string, at: number, count: number): void {
  const track = trackRangesForUndo(datasetId); // undo and redo of this edit restore the analysis ranges it shifted
  shiftNamedRanges((r) => shiftNamedRangesForInsert(r, datasetId, at, count));
  mapRanges(datasetId, (range) => shiftRangeForInsert(range, at, count));
  mapPlotRanges(datasetId, (range) => shiftRangeForInsert(range, at, count));
  mapCurveRows(datasetId, (range) => shiftRangeForInsert(range, at, count));
  mapPanelRanges(datasetId, (range) => shiftRangeForInsert(range, at, count), (lost) => `${lost.join(", ")}: the panel row range was cleared`);
  shiftRecordedRanges(datasetId, { kind: "insert", at, count }); // saved fits, peak tables and results
  track();
}

export function shiftRowRangesForDelete(datasetId: string, deleted: ReadonlySet<number>): void {
  const track = trackRangesForUndo(datasetId);
  shiftNamedRanges((r) => shiftNamedRangesForDelete(r, datasetId, deleted));
  mapRanges(datasetId, (range) => shiftRangeForDelete(range, deleted));
  mapPlotRanges(datasetId, (range) => shiftRangeForDelete(range, deleted));
  mapCurveRows(datasetId, (range) => shiftRangeForDelete(range, deleted));
  mapPanelRanges(datasetId, (range) => shiftRangeForDelete(range, deleted), (lost) => `${lost.join(", ")} no longer exist${lost.length === 1 && lost[0].startsWith("row ") ? "s" : ""}: the panel row range was cleared`);
  shiftRecordedRanges(datasetId, { kind: "delete", deleted });
  track();
}

/** Status-line note for a sort or Move rows: a range is by position, so it now
 *  covers different rows. "" when this worksheet has none. */
export function rowRangeOrderNote(datasetId: string): string {
  const count = ranges(datasetId).length + plotRangeCount(datasetId) + curveRowsCount(datasetId) + panelRangeCount(datasetId) + useApp.getState().namedRanges.filter((r) => r.target.datasetId === datasetId && r.target.rows && !r.rowsStale).length;
  return count ? `; ${count} row range${count === 1 ? " is" : "s are"} by position and now cover${count === 1 ? "s" : ""} different rows` : "";
}
