// Trash helpers only the lazy report and figure stores call. Split out of `trash.ts` to keep them out of the entry chunk.

import type { FigureDocument } from "../lib/figureDocument";
import { byteSize, dataStructByteEstimate, figureDocByteEstimate, type SliceGet, type SliceSet } from "./trash";

/** `removeReport`/`removeFigureDoc`: the dataset model
 *  (`removeDatasetsWithTrash`): record one undo step, capture to trash, then
 *  remove. Both collections live in the undo snapshot, so a delete that
 *  recorded nothing let an undo of any OLDER edit resurrect the item (undo
 *  audit). An unknown id records, trashes and writes nothing. */
export function removeReportWithTrash(get: SliceGet, set: SliceSet, id: string): void {
  const report = get().reports.find((r) => r.id === id);
  if (!report) return;
  get().recordHistory("delete report");
  get().sendEntriesToTrash([{ kind: "report", at: Date.now(), bytes: byteSize(report), report }]);
  set((s) => ({ reports: s.reports.filter((r) => r.id !== id), openReportId: s.openReportId === id ? null : s.openReportId }));
}

export function removeFigureDocWithTrash(get: SliceGet, set: SliceSet, id: string): void {
  const doc = get().figureDocs.find((f) => f.id === id);
  if (!doc) return;
  get().recordHistory("delete figure");
  get().sendEntriesToTrash([{ kind: "figureDoc", at: Date.now(), bytes: figureDocByteEstimate(doc), doc }]);
  set((s) => ({ figureDocs: s.figureDocs.filter((f) => f.id !== id) }));
}

/** Size estimate for an `editableFigure` entry: the exact size of the
 *  document WITHOUT its frozen snapshot, plus the snapshot's estimate. A
 *  live document has no snapshot and is measured exactly. */
export function editableFigureByteEstimate(document: FigureDocument): number {
  const snapshot = document.data.snapshot;
  if (!snapshot) return byteSize(document);
  return byteSize({ ...document, data: { mode: document.data.mode } }) + dataStructByteEstimate(snapshot);
}
