// Library drag-and-drop dataTransfer types — extracted out of the retired
// useLibraryTree.ts (LIBRARY_WORKBOOK_UX_PLAN PR C) since these are drag
// plumbing, not view-model. The tree renderer itself now lives in
// LibraryTree.tsx / useLibraryHierarchyRows.ts, consuming lib/libraryHierarchy
// directly; this file is unchanged drag-source/target wiring only.

/** dataTransfer type for an internal dataset drag (row → folder, or row →
 *  drop-between-rows to reorder — GUI_INTERACTION_PLAN #13 item 3b). Distinct
 *  from an OS file drop, so the Library's file-import handler can ignore
 *  these. */
export const DATASET_DND = "application/x-qz-dataset";

/** dataTransfer type for an internal folder drag (folder header → folder
 *  header, for reparent/reposition — item 3b). Distinct from DATASET_DND so a
 *  drop target can tell a dragged folder from a dragged dataset without
 *  decoding the payload (only `types` is readable during dragover; the
 *  payload itself is only readable on drop). */
export const FOLDER_DND = "application/x-qz-folder";

/** dataTransfer type for an internal workbook drag (workbook header →
 *  folder header, to move the workbook — and every member worksheet's
 *  folderId with it — into that folder). LIBRARY_WORKBOOK_UX_PLAN PR C
 *  review fix: replaces the retired worksheet→folder gesture (DATASET_DND
 *  onto FolderRow) now that the tree places a worksheet by its WORKBOOK,
 *  not its own `folderId` — the workbook is the thing that actually owns
 *  folder placement (lib/libraryHierarchy.ts). Distinct from FOLDER_DND/
 *  DATASET_DND for the same "identify the drag kind from `types` alone
 *  during dragover" reason. A multi-selection drag puts a JSON array of
 *  dataset ids here instead (useRowDrag.tsx). */
export const WORKBOOK_DND = "application/x-qz-workbook";

/** dataTransfer type for the Curve Fit results table's drag handle (dropped on a graph: the table is added there). */
export const FIT_TABLE_DND = "application/x-qz-fit-table";

/** dataTransfer type for worksheet column header(s) dragged out of a sheet
 *  (payload `{ datasetId, cols }`): onto a plot to add curves, onto another
 *  header to reorder. */
export const COLUMN_DND = "application/x-qz-columns";
