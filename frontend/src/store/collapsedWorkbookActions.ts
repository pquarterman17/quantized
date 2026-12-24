// Store actions for a single-sheet workbook shown as ONE Library row
// (lib/libraryHierarchy's collapsedSheetOf; menu pieces are in
// components/Library/collapsedWorkbook.ts): the row acts as the WORKBOOK for
// rename and move, so these touch both the workbook and its sheet.
//
// Rename and move live in store/collapsedWorkbookMoves.ts (bundle diet slice
// 32): only the lazy Library row, workshops and menus call them, so the entry
// chunk keeps just the remove half, which the eager dataset-removal helpers use.

import { pruneDanglingWorkbookScopeTemplates } from "../lib/quickPlotTemplatePrune";
import { refuseProtected } from "../lib/sheetProtection";
import { removeDatasetsPatch } from "./removeDatasets";
import { useApp } from "./useApp";

export * from "./collapsedWorkbookMoves";

/** Remove `ids` as the Library does for collapsed single-sheet rows: a row
 *  whose workbook holds ONLY that sheet stands for the workbook, so removing
 *  it deletes the workbook too (`deleteWorkbook`: members to Trash, its scoped
 *  Quick Plot templates pruned) instead of stranding a memberless ghost. Every
 *  other id takes the plain `removeDatasets` path, whose semantics are
 *  unchanged (a workbook that loses its last sheet that way stays alive). One
 *  Undo step restores everything. */
export function removeDatasetsPruningCollapsed(ids: readonly string[]): void {
  if (ids.length === 0) return;
  const get = useApp.getState;
  const s = get();
  if (refuseProtected(s, ids)) return; // the whole removal, not half of it
  const drop = new Set(ids);
  const collapsed = new Set<string>();
  for (const w of s.workbooks) {
    if (w.originBook) continue;
    const members = s.datasets.filter((d) => d.workbookId === w.id);
    if (members.length === 1 && drop.has(members[0].id)) collapsed.add(w.id);
  }
  if (collapsed.size === 0) {
    s.removeDatasets([...ids]);
    return;
  }
  removeToTrash(ids, collapsed);
}

/** Remove datasets `ids` and workbooks `books` (with every sheet in them) in ONE step. Everything is captured for the
 *  Trash BEFORE anything is removed: removing one at a time would file later sheets with their formula links to the
 *  earlier ones already cut, at positions that had already shifted. */
export function removeToTrash(ids: readonly string[], books: ReadonlySet<string>): void {
  const s = useApp.getState();
  const named = new Set(ids);
  const doomed = s.datasets.filter((d) => named.has(d.id) || (d.workbookId != null && books.has(d.workbookId)));
  const gone = doomed.map((d) => d.id);
  if ((gone.length === 0 && books.size === 0) || refuseProtected(s, gone)) return;
  s.recordHistory("remove datasets");
  useApp.getState().sendToTrash(doomed);
  useApp.setState((st) => {
    const workbooks = st.workbooks.filter((w) => !books.has(w.id));
    return {
      ...removeDatasetsPatch(st, gone),
      workbooks,
      quickPlotTemplates: pruneDanglingWorkbookScopeTemplates(st.quickPlotTemplates, new Set(workbooks.map((w) => w.id))),
    };
  });
}
