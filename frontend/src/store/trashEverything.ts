// "Delete all…": every Library item goes to the Trash. The clear that follows opens an empty document (new
// docEpoch), so the entries are captured BEFORE it and then filed under the new document too; undoing the clear
// brings the objects back, and a live object is never listed as trashed (lib/trashVisible.ts).

import { inOpenProject } from "../lib/trashVisible";
import { captureFolderDeletion } from "./folderDelete";
import { byteSize, figureDocByteEstimate, trashEntryId, type FolderTrashEntry, type TrashEntry } from "./trash";
import { editableFigureByteEstimate } from "./trashFigures";
import { useApp, type AppState } from "./useApp";

/** The workbooks a "delete with contents" removes, with what restoring them needs (FolderTrashEntry.books). */
export function folderBooks(
  s: Pick<AppState, "folders" | "workbooks" | "quickPlotTemplates">,
  ids: ReadonlySet<string>,
): NonNullable<FolderTrashEntry["books"]> {
  return {
    list: s.workbooks.filter((w) => ids.has(w.id)),
    templates: s.quickPlotTemplates.filter((t) => t.scope.kind === "workbook" && ids.has(t.scope.workbookId)),
    wbOrder: s.workbooks.map((w) => w.id),
    folderOrder: s.folders.map((f) => f.id),
  };
}

/** Capture now; call the returned function after the clear. */
export function trashEverything(): () => void {
  const s = useApp.getState();
  const at = Date.now();
  const before = s.trash.filter((e) => inOpenProject(s, e));
  const folders: TrashEntry[] = s.folders
    .filter((f) => !f.parentId)
    .flatMap((f) => {
      const capture = captureFolderDeletion(s, f.id, "cascade");
      const withContents = capture?.datasets.map((m) => m.id);
      const books = folderBooks(s, new Set(capture?.workbooks.map((m) => m.id)));
      return capture ? [{ kind: "folder" as const, at, bytes: byteSize(capture) + byteSize(books), ...capture, withContents, books }] : [];
    });
  const others: TrashEntry[] = [
    ...s.editableFigures.map((document) => ({ kind: "editableFigure" as const, at, bytes: editableFigureByteEstimate(document), document })),
    ...s.figureDocs.map((doc) => ({ kind: "figureDoc" as const, at, bytes: figureDocByteEstimate(doc), doc })),
    ...s.pages.map((page) => ({ kind: "page" as const, at, bytes: byteSize(page), page })),
    ...s.reports.map((report) => ({ kind: "report" as const, at, bytes: byteSize(report), report })),
    ...s.analysisResults.map((result) => ({ kind: "analysisResult" as const, at, bytes: byteSize(result), result })),
    ...folders,
  ];
  s.sendEntriesToTrash(others, at);
  // Datasets last, so they list first; sendToTrash sizes them by estimate (serialising a big one stalls).
  useApp.getState().sendToTrash(s.datasets, at);
  const mine = new Set([...before, ...others].map(trashEntryId));
  for (const d of s.datasets) mine.add(`dataset:${d.id}`);
  return () => {
    const docEpoch = useApp.getState().docEpoch;
    useApp.setState((st) => ({
      trash: st.trash.map((e) => (mine.has(trashEntryId(e)) && !e.docs?.includes(docEpoch) ? { ...e, docs: [...(e.docs ?? []), docEpoch] } : e)),
    }));
  };
}
