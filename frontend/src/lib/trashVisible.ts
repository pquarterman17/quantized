// What the Trash shows. Trash sits outside undo history, so Ctrl+Z after a delete brings an object back while its
// entry stays: an entry whose object is live again is not "in the Trash" (a Redo puts it back in). Entries belong to
// the project they were deleted from (`docs`), so another project never lists or restores them.

import { trashEntryId, type TrashEntry } from "../store/trash";
import type { AppState } from "../store/useApp";

export const inOpenProject = (s: Pick<AppState, "docEpoch">, e: TrashEntry): boolean => !e.docs || e.docs.includes(s.docEpoch);

type LiveState = Pick<AppState, "trash" | "docEpoch" | "datasets" | "editableFigures" | "figureDocs" | "pages" | "reports" | "analysisResults" | "folders">;

/** Exactly the state `visibleTrash` reads: a view selects these (shallow-compared), so nothing else re-renders it. */
export const trashSlices = ({ trash, docEpoch, datasets, editableFigures, figureDocs, pages, reports, analysisResults, folders }: LiveState): LiveState => ({
  trash, docEpoch, datasets, editableFigures, figureDocs, pages, reports, analysisResults, folders,
});

export function visibleTrash(s: LiveState): TrashEntry[] {
  if (!s.trash.length) return s.trash;
  const live = new Set([
    ...s.datasets.map((x) => `dataset:${x.id}`),
    ...s.editableFigures.map((x) => `editableFigure:${x.id}`),
    ...s.figureDocs.map((x) => `figureDoc:${x.id}`),
    ...s.pages.map((x) => `page:${x.id}`),
    ...s.reports.map((x) => `report:${x.id}`),
    ...s.analysisResults.map((x) => `analysisResult:${x.id}`),
    ...s.folders.map((x) => `folder:${x.id}`),
  ]);
  return s.trash.filter((e) => inOpenProject(s, e) && !live.has(trashEntryId(e)));
}
