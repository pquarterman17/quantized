// The Library dataset row's context menu (GUI_REDESIGN_PLAN section 5): one menu
// for a single row and a different, shorter one for a multi-selection, each at
// most 14 rows and holding only commands for what was clicked. The fixed items
// come from the dataset registry (lib/datasetContextActions.ts), which the ⌘K
// palette lists too, so a command that left the menu (Move up / Move down, the
// per-row bulk verbs) is still reachable there.
//
// Pure function: reads `useApp.getState()` directly for `selectedIds`
// (evaluated once per DatasetRow render, not a subscribed hook).

import { buildMenuItems, type DatasetActionTarget } from "../../lib/contextActions";
import {
  datasetCoreActions,
  datasetCorrectionsActions,
  datasetMultiSelectActions,
  datasetNewFolderAction,
  datasetRemoveActions,
} from "../../lib/datasetContextActions";
import { addToCurrentGraph, addToGraphBlock } from "../../lib/addToGraph";
import { exportSelection, moveSelectionDialog, tagSelectionDialog } from "../../lib/bulkLibraryActions";
import { useDatasetMathSeed } from "../../lib/datasetMathSeed";
import { datasetCombineSeparateActions } from "../../lib/combineSeparateActions";
import { datasetDerivedWorksheetActions } from "../../lib/derivedWorksheetActions";
import { datasetSourceRowsActions } from "../../lib/sourceRowsAction";
import { datasetMetaFactorsAction } from "../../lib/metaFactorsAction";
import { isOriginBookDataset } from "../../lib/grouping";
import { withQuickPlot } from "../../lib/quickPlotActions";
import type { WorkbookLibraryNode } from "../../lib/libraryHierarchy";
import type { Dataset, FolderNode } from "../../lib/types";
import {
  COLLAPSED_SKIPPED_DATASET_ACTIONS,
  collapsedDeleteItems,
  collapsedMoveItems,
  collapsedWorkbookGroups,
} from "./collapsedWorkbook";
import { joinGroups, keyed, submenuItem } from "./rowMenuGroups";
import { askParams } from "../overlays/ParamDialog";
import { useApp } from "../../store/useApp";
import type { ContextMenuItem } from "../overlays/ContextMenu";

const addToGraphItem = (ids: readonly string[]): ContextMenuItem => {
  const why = addToGraphBlock(ids);
  return { label: ids.length > 1 ? `Add ${ids.length} to current graph` : "Add to current graph", run: () => addToCurrentGraph(ids), disabled: why !== null, title: why ?? undefined };
};

/** The labels the "Panels" submenu shows; the registry keeps the long ones for the palette. */
const PANEL_ROWS: readonly (readonly [string, string])[] = [
  ["dataset.panelRow", "Side by side"],
  ["dataset.panelColumn", "Stacked"],
  ["dataset.panelGrid", "Grid"],
  ["dataset.overlay", "Overlay with separate Y scales"],
];

/** The panel opens on the two selected datasets, the plotted one first. */
function openDatasetMath(ids: readonly string[]): void {
  const s = useApp.getState();
  const [a, b] = s.activeId === ids[1] ? [ids[1], ids[0]] : ids;
  useDatasetMathSeed.setState({ pair: [a!, b!] });
  s.setDatasetMathOpen(true);
}

/** One "Move to" destination list, shared by the single and the bulk menu. */
function moveRows(
  ids: readonly string[],
  folders: readonly FolderNode[],
  currentFolder: string | null | undefined,
  workbook: WorkbookLibraryNode | undefined,
): ContextMenuItem[] {
  if (workbook) return collapsedMoveItems(workbook, ids, folders);
  const move = useApp.getState().moveDatasetsToFolder; // one undo step for the whole selection
  const here = (id: string | null) => ids.length === 1 && (currentFolder ?? null) === id;
  const row = (label: string, id: string | null): ContextMenuItem => ({
    label,
    run: () => move([...ids], id),
    disabled: here(id),
    title: here(id) ? "Already there." : undefined,
  });
  return [...folders.map((f) => row(f.name, f.id)), ...(currentFolder || ids.length > 1 ? [row("Top level", null)] : [])];
}

export function buildDatasetRowMenu(
  d: Dataset,
  active: boolean,
  selected: boolean,
  folders: FolderNode[],
  canMoveUp: boolean,
  canMoveDown: boolean,
  onRename: () => void,
  onAddTag: () => void,
  onStageOpen?: () => void,
  /** The single-sheet workbook this row stands for (collapsedWorkbook.ts). */
  workbook?: WorkbookLibraryNode,
  onFocusWorkbook?: () => void,
): ContextMenuItem[] {
  const { selectedIds } = useApp.getState();
  // A collapsed row can read "selected" through its WORKBOOK's selection alone;
  // only the dataset selection decides what a bulk action targets.
  if (workbook && !selectedIds.includes(d.id)) selected = false;
  const target: DatasetActionTarget = {
    dataset: d,
    active,
    selected,
    selectedIds,
    canMoveUp,
    canMoveDown,
    onRename,
    onAddTag,
    onStageOpen,
  };
  const wb = workbook ? collapsedWorkbookGroups(workbook, onRename, onStageOpen, onFocusWorkbook) : null;
  const remove = buildMenuItems(datasetRemoveActions, target);

  // A multi-selection gets its own short menu: only commands that act on all of it.
  if (selected && selectedIds.length > 1) {
    const n = selectedIds.length;
    const bulk = (id: string) => buildMenuItems(datasetMultiSelectActions.filter((a) => a.id === id), target);
    const moveTo = moveRows(selectedIds, folders, d.folderId, workbook);
    return joinGroups(
      [
        ...bulk("dataset.plotSelectedTogether"),
        ...submenuItem("Panels", PANEL_ROWS.flatMap(([id, label]) => bulk(id).map((i) => ({ ...i, label }) as ContextMenuItem))),
        addToGraphItem(selectedIds),
      ],
      [
        ...bulk("dataset.mergeSelected"),
        ...buildMenuItems(datasetCombineSeparateActions.filter((a) => a.id === "dataset.combine"), target),
        ...(n === 2 ? [{ label: "Dataset math…", run: () => openDatasetMath(selectedIds) } as ContextMenuItem] : []),
      ],
      [
        { label: "Tag…", run: () => void tagSelectionDialog(askParams, selectedIds) },
        ...submenuItem(`Move ${n} to`, moveTo.length ? moveTo : [{ label: "Move…", run: () => void moveSelectionDialog(askParams, selectedIds) }]),
        { label: `Export ${n} items…`, run: () => exportSelection(selectedIds) },
      ],
      keyed(remove, "Del"),
    );
  }

  // withQuickPlot (lib/quickPlotActions.ts) is shared with the palette's list.
  const core = withQuickPlot(datasetCoreActions).filter((a) => !workbook || !COLLAPSED_SKIPPED_DATASET_ACTIONS.has(a.id));
  const pick = (...ids: string[]) => ids.flatMap((id) => buildMenuItems(core.filter((a) => a.id === id), target));

  return joinGroups(
    [
      // Enter opens the row, which for an Origin book may be its worksheet rather than a plot.
      ...(isOriginBookDataset(d) ? pick("dataset.plot") : keyed(pick("dataset.plot"), "Enter")),
      addToGraphItem([d.id]),
      ...pick("dataset.plotInNewWindow"),
      ...submenuItem("Open", joinGroups(
        pick("dataset.openWorksheetWindow", "dataset.openMap", "dataset.reflMap", "dataset.mapOperations", "dataset.techniqueWorkspace"),
        pick("dataset.quickPlot", "dataset.configureQuickPlot", "dataset.quickPlotWith"),
        // A linked subset goes back to its source rows; a filed one to its folder; a lone sheet focuses its workbook.
        [...buildMenuItems(datasetSourceRowsActions, target), ...pick("dataset.showInFolder"), ...(wb?.focus ?? [])],
      )),
    ],
    [
      ...keyed(wb ? wb.rename : pick("dataset.rename"), "F2"),
      ...(wb ? wb.duplicate : pick("dataset.duplicate")),
      ...pick("dataset.addTag"),
      ...(wb ? submenuItem("Workbook", [...wb.addSheet, ...wb.copy]) : pick("dataset.addSheet")),
      ...submenuItem("Move to", joinGroups(
        moveRows([d.id], folders, workbook ? workbook.entity.folderId : d.folderId, workbook),
        buildMenuItems([datasetNewFolderAction], target),
      )),
    ],
    [
      ...submenuItem("Source", [...pick("dataset.reimport"), ...(wb?.reimport ?? []), ...pick("dataset.autoUpdate", "dataset.autoUpdateNow"), ...(wb?.reveal ?? [])]),
      ...submenuItem("Derive", joinGroups(
        d.corrections ? buildMenuItems(datasetCorrectionsActions, target) : [],
        // Each entry gates its OWN visibility (hidden).
        [...buildMenuItems(datasetDerivedWorksheetActions, target), ...pick("dataset.split"), ...buildMenuItems([datasetMetaFactorsAction], target)],
        [...(wb?.combine ?? []), ...buildMenuItems(datasetCombineSeparateActions, target)],
      )),
      { label: "Export as CSV", run: () => exportSelection([d.id]) },
      ...(wb?.properties ?? []),
    ],
    // A lone collapsed row deletes the WORKBOOK (grouping + sheet, one Undo).
    keyed(workbook ? collapsedDeleteItems(workbook) : remove, "Del"),
  );
}
