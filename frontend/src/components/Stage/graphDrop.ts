// Drag a dataset or a book from the Library onto a GRAPH (origin gap audit 3
// N1): its Y columns join the graph as linked curves. Shared by the focused
// stage (components/Stage/AxisDropZones.tsx, which also serves the lone
// maximized window that has no frame) and a framed window's plot body
// (components/windows/PlotWindowFrame.tsx). The work loads on drop.

import { COLUMN_DND, DATASET_DND, FIT_TABLE_DND, WORKBOOK_DND } from "../Library/dnd";
import type { AxisZone } from "../../lib/dragaxis";
import { importDroppedFiles } from "../../lib/fileDrop";
import { onLoadFailure, runLazy } from "../../lib/runLazy";
import { importNow, stateNow } from "../../store/importNow";

/** Is this drag something a graph drop adds: a Library dataset or book, worksheet column(s), or the Curve Fit results table? */
export function isLibraryDrag(types: readonly string[]): boolean {
  return types.includes(DATASET_DND) || types.includes(WORKBOOK_DND) || types.includes(FIT_TABLE_DND);
}

/** The results table's drop, put here by its drag handle while a drag of it goes (Stage/fitTableDrag: lazy code). */
export let fitTableDrop: (() => void) | null = null;
export const setFitTableDrop = (drop: (() => void) | null): void => void (fitTableDrop = drop);

/** Add what `dt` carries to the graph showing `targetId`: a Library book or
 *  dataset, worksheet column(s) (`zone`: the stage's edge band they landed on,
 *  null = the plot body: add as Y), or -- `onWindow`, the plot window they were
 *  dropped on -- OS files (imported once; the window-wide handler then sees the
 *  drop taken). The work loads on drop. */
export function dropOntoGraph(targetId: string, dt: DataTransfer, zone: AxisZone | null = null, onWindow?: { id: string; e: DragEvent }): void {
  if (dt.types.includes(FIT_TABLE_DND)) return void fitTableDrop?.();
  const dropped = {
    before: onWindow && stateNow(), // the windows and focus as they were: an import re-points them (store/columnGraphDrop)
    book: dt.getData(WORKBOOK_DND),
    dataset: dt.getData(DATASET_DND),
    columns: dt.getData(COLUMN_DND),
    imported: onWindow && dt.types.includes("Files") ? importDroppedFiles(onWindow.e, importNow) : undefined,
    zone,
    windowId: onWindow?.id,
  };
  if (!dropped.book && !dropped.dataset && !dropped.columns && !dropped.imported) return;
  void runLazy("Adding curves…", () => import("../../store/columnGraphDrop")).then((m) => m.dropOnto(targetId, dropped), onLoadFailure);
}
