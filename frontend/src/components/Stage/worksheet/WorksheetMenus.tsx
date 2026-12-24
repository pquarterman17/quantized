// The worksheet's right-click menus — column header, row number and text
// column — moved out of WorksheetPane under the component ceiling. The item
// lists are the pure builders in ./worksheetMenuModel.ts (plot, sort, Set As) and
// ./worksheetEditMenus.ts (Origin's column and row structure commands); this
// component only wires them to the dataset and opens the ContextMenu.
//
// A command acts on the whole selection when the right-clicked line is part
// of it, otherwise on just that line — the spreadsheet convention, and the one
// the toolbar's "N selected" buttons follow.

import type { LookMap } from "../../../lib/cellLooks";
import { isCategoricalChannel } from "../../../lib/categorical";
import { canOrderLevels } from "../../../lib/levelOrderEligible";
import { effectiveDesignations, type OriginDesignation } from "../../../lib/columnmeta";
import { isRederived } from "../../../lib/rederived";
import type { Dataset } from "../../../lib/types";
import { openFigureDialog } from "../../../store/figureDialogs";
import { deleteRowsAt, insertRowsAbove, moveWorksheetRows } from "../../../store/moveRows";
import { setColumnsModelingType } from "../../../store/columnTypeActions";
import { useRecode } from "../../../store/recode";
import { useLevelOrderPanel } from "../../../store/levelOrderPanel";
import { sortWorksheetRows } from "../../../store/sortRows";
import { deleteColumns, insertColumn, moveColumn } from "../../../store/worksheetColumns";
import ContextMenu, { type ContextMenuItem } from "../../overlays/ContextMenu";
import { CORNER_COL } from "./GridHeader";
import { addToGraphItems } from "./addToGraphMenu";
import { labelRowItems } from "./labelRowsMenu";
import type { WorksheetView } from "./useWorksheetView";
import type { ScvTarget } from "../../../lib/setColumnValues";
import { columnFormatDialog } from "./columnFormatDialog";
import { textColumnFormatItems } from "./textColumnFormatDialog";
import { textColumnCategoryItems } from "./textColumnCategoryDialog";
import { fillColumnsDialog, setRowCountDialog, sortWorksheetDialog } from "./worksheetDialogs";
import { legendFromParamsDialog, orderByParamDialog } from "./worksheetParamDialogs";
import { sortColumnsDialog } from "./sortColumnsDialog";
import { modelingTypeItems } from "./columnTypeMenu";
import { columnTypeItems } from "./columnTypeItems";
import { complexItems } from "./complexItems";
import { cellRulesItems } from "./cellRulesDialog";
import { rowStyleItems } from "./rowStyleDialog";
import { columnViewItems, type ColumnViewControls } from "./columnViewMenu";
import { columnEditItems, rowEditItems, type ColumnMove } from "./worksheetEditMenus";
import { columnMenuItems, rowMenuItems } from "./worksheetMenuModel";
import { cellBlockItems } from "./cellMenu";
import { complexPairItems } from "./complexPairMenu";
import { rowSelectionItems } from "./rowSelectionMenu";
import { rowViewItems } from "./rowViewMenu";
import { cellNoteItems } from "./cellNoteMenu";
import { cellMaskItems } from "./cellMaskMenu";
import { lookItems } from "./lookMenu";
import { graphItems } from "./cellGraphMenu";
import { mergeItems } from "./cellMergeMenu";
import { lookTargetOf, type LookSelection } from "./lookScope";
import { useCellLooks } from "./useCellLooks";
import { keptFormulaItems } from "./keptFormulaView";
import { mirrorCellItems, mirrorHeaderItems } from "./mirrorMenu";
import { useApp } from "../../../store/useApp";
import { subsetItems, subsetSourceName } from "./subsetMenu";
import { editRefusalNotice } from "../../../lib/rederived";
import type { BlockOpsApi } from "./useWorksheetBlockOps";
import { onLoadFailure, runLazy } from "../../../lib/runLazy";

export type WorksheetMenu =
  | { kind: "col" | "row" | "cell"; target: number; /** the cell's column */ col?: number; x: number; y: number }
  | { kind: "text"; name: string; x: number; y: number };

export interface WorksheetMenusProps {
  ds: Dataset;
  view: WorksheetView;
  menu: WorksheetMenu | null;
  onClose: () => void;
  /** Open the header-row editor for `col` near (x, y). */
  onEditHeader: (col: number) => void;
  /** Open the Set Column Values dialog on a column, or for a new one. */
  onSetColumnValues: (target: ScvTarget) => void;
  /** Hide / Show / Freeze for the column menu (absent = none offered). */
  colView?: ColumnViewControls;
  /** Open Text to columns on a text column (absent = the entry is hidden). */
  onTextToColumns?: (textName: string) => void;
  /** The cell range's block operations (Cut / Copy / Paste / Clear) for the cell menu. */
  blockOps?: BlockOpsApi;
  /** The grid selection, for the cell menu's Look entries. */
  look?: LookSelection;
}

export default function WorksheetMenus({ ds, view, menu, onClose, onEditHeader, onSetColumnValues, colView, blockOps, onTextToColumns, look }: WorksheetMenusProps) {
  const { map: looks } = useCellLooks(ds.data.metadata);
  const subsetSource = useApp((st) => subsetSourceName(ds, st.datasets));
  if (!menu) return null;
  if (menu.kind === "text") {
    return (
      <ContextMenu
        x={menu.x}
        y={menu.y}
        help={{ label: "worksheets", query: "worksheet" }}
        onClose={onClose}
        items={[
          { label: "Sort ascending (by text)", run: () => sortWorksheetRows(ds.id, menu.name, 1) },
          { label: "Sort descending (by text)", run: () => sortWorksheetRows(ds.id, menu.name, -1) },
          ...textColumnFormatItems(ds, menu.name),
          ...textColumnCategoryItems(ds, menu.name),
          ...(onTextToColumns ? [{ label: "Text to columns…", title: "Split this column by a delimiter into a new worksheet (the source is unchanged)", run: () => onTextToColumns(menu.name) }] : []),
          ...(isRederived(ds) ? [] : rowStyleItems(ds, menu.name)),
        ]}
      />
    );
  }
  if (menu.kind === "col" && menu.target === CORNER_COL) {
    // N8: the "#" corner cell, like Excel's select-all box.
    const none = view.selected.size === 0 && view.selectedCols.size === 0;
    return (
      <ContextMenu
        x={menu.x}
        y={menu.y}
        help={{ label: "worksheets", query: "worksheet" }}
        onClose={onClose}
        items={[
          { label: "Select all rows", run: () => view.setRowSelection([...view.order]) },
          ...labelRowItems(ds),
          { label: "Clear selection", disabled: none, title: none ? "Nothing is selected." : undefined, run: () => { view.clearRowSelection(); view.clearColSelection(); } },
        ]}
      />
    );
  }
  const readOnly = isRederived(ds);
  const t = menu.target;
  const items =
    menu.kind === "col"
      ? columnItems(ds, view, t, readOnly, onEditHeader, onSetColumnValues, colView, looks)
      : menu.kind === "cell" && blockOps
        ? [...subsetItems(ds, subsetSource), ...mirrorCellItems(ds, menu.col, t), ...cellBlockItems({ ops: blockOps, readOnlyReason: readOnly ? editRefusalNotice(ds) : null }), ...cellNoteItems(ds, menu.col, t), ...lookItems(ds, look ? lookTargetOf(look) : null, looks), ...mergeItems(ds, look), ...graphItems(ds, t, menu.col ?? 0), { separator: true } as const, ...(blockOps.mask ? cellMaskItems(ds, blockOps.mask(), blockOps.hasBlock) : []), ...rowItems(ds, view, t, readOnly, looks)]
        : [...subsetItems(ds, subsetSource), ...rowItems(ds, view, t, readOnly, looks)];
  return <ContextMenu x={menu.x} y={menu.y} help={{ label: "worksheets", query: "worksheet" }} onClose={onClose} items={items} />;
}

function columnItems(
  ds: Dataset,
  view: WorksheetView,
  col: number,
  readOnly: boolean,
  onEditHeader: (col: number) => void,
  onSetColumnValues: (target: ScvTarget) => void,
  colView?: ColumnViewControls,
  looks: LookMap = {},
): ContextMenuItem[] {
  // The header selection when the clicked column is in it, else just the
  // clicked column — never a cell range that merely crosses it, so a header
  // right-click can't delete columns the user didn't select as columns.
  const targets = view.selectedCols.has(col) ? [...view.selectedCols].sort((a, b) => a - b) : [col];
  const baseCount = view.baseCount;
  const move = (c: number, where: ColumnMove) =>
    moveColumn(ds.id, c, where === "left" ? c - 1 : where === "right" ? c + 1 : where === "first" ? 0 : baseCount - 1);
  return [
    ...columnMenuItems(col, {
      xKey: view.xKey,
      yKeys: view.yKeys,
      labelCount: view.data.labels.length,
      setXKey: view.setXKey,
      setYKeys: view.setYKeys,
      // A DATA sort, as Origin's column Sort is (store/sortRows.ts).
      sortAsc: (c) => sortWorksheetRows(ds.id, c, 1),
      sortDesc: (c) => sortWorksheetRows(ds.id, c, -1),
      viewSortMark: view.sortMark,
      toggleViewSort: view.toggleSort,
      // A live graph's sheet is rebuilt from its curves: no formula column there.
      onNewColumn: ds.linkedCurves ? undefined : () => onSetColumnValues({ kind: "new" }),
      showStats: view.showStats,
      onToggleStats: () => view.setShowStats((v) => !v),
      onPlotSelection: () => view.plotCols(targets, "replace"),
      onAddSelectionToPlot: () => view.plotCols(targets, "add"),
      onOpenInGraphBuilder: () => view.openInGraphBuilder(targets),
      onPlotSetup: () => openFigureDialog({ kind: "plotSetup", seed: { datasetId: ds.id, cols: targets, mode: "replace" } }),
      ...(readOnly
        ? {}
        : {
            designationOf: (c: number) => effectiveDesignations(ds.data, ds.columnDesignations)[c],
            setDesignation: (c: number, d: OriginDesignation) =>
              void runLazy("Loading Set As…", () => import("../../../store/columnDesignationActions")).then(
                (m) => m.setColumnDesignation(ds.id, c, d),
                onLoadFailure,
              ),
          }),
    }),
    ...addToGraphItems(ds, targets),
    ...(readOnly ? [] : complexPairItems(ds, col, view)),
    ...(readOnly || targets.every((c) => c < 0)
      ? []
      : [
          { separator: true } as const,
          ...modelingTypeItems(targets, ds.channelTypes, (cols, t) => setColumnsModelingType(ds.id, cols, t)),
          ...columnTypeItems(ds, targets),
          ...complexItems(ds, targets, view),
        ]),
    ...(colView ? [{ separator: true } as const, ...columnViewItems(colView, targets)] : []),
    ...cellRulesItems(ds, targets),
    ...lookItems(ds, { kind: "cols", cols: targets }, looks),
    ...labelRowItems(ds),
    ...(readOnly ? [] : rowStyleItems(ds, col)),
    ...(readOnly
      ? []
      : columnEditItems(col, {
          baseCount,
          targets,
          editHeader: onEditHeader,
          setColumnValues: (c) => onSetColumnValues({ kind: "column", col: c }),
          fill: (kind) => void fillColumnsDialog(ds, targets, kind),
          setRowCount: () => void setRowCountDialog(ds),
          samplingInterval: () => void runLazy("Loading…", () => import("./samplingIntervalDialog")).then((m) => m.samplingIntervalDialog(ds, col), onLoadFailure),
          numberFormat: () => void columnFormatDialog(ds, targets),
          legendFromParams: () => void legendFromParamsDialog(ds, targets),
          orderByParam: () => void orderByParamDialog(ds, targets),
          insertColumn: (c) => insertColumn(ds.id, Math.max(0, c)),
          addColumn: () => insertColumn(ds.id, baseCount),
          deleteColumns: () => {
            deleteColumns(ds.id, targets);
            view.clearColSelection();
          },
          moveColumn: move,
          sortWorksheet: () => void sortWorksheetDialog(ds, view.xName, view.textCols),
          sortColumns: () => void sortColumnsDialog(ds, targets),
        })),
    ...(readOnly || ds.linkedCurves ? [] : [...keptFormulaItems(ds, col), ...mirrorHeaderItems(ds, col)]),
    // J2: only a real, categorical value column can be recoded (never the x
    // column or a column with no level table). JMP_GAP J1 (Group O-2b): the
    // same guard covers Reorder levels, which sets the TINY panel-flag store
    // (store/levelOrderPanel.ts) directly, not the heavy store/levelOrder.ts —
    // importing that would pull lib/recode.ts into the eager bundle.
    ...(col >= 0 && canOrderLevels(ds.data, col)
      ? ([
          { separator: true },
          ...(isCategoricalChannel(ds.data, col) ? [{ label: "Recode…", run: () => useRecode.getState().openRecode(ds.id, col) }] : []),
          {
            label: "Reorder levels…",
            title: isCategoricalChannel(ds.data, col) ? undefined : "Set the order this column's values take as categories: on a category axis, in groups, in a legend, in a filter",
            run: () => useLevelOrderPanel.getState().openPanel(ds.id, col),
          },
        ] as const)
      : []),
  ];
}

function rowItems(ds: Dataset, view: WorksheetView, row: number, readOnly: boolean, looks: LookMap): ContextMenuItem[] {
  const targets = view.selected.has(row) ? [...view.selected].sort((a, b) => a - b) : [row];
  return [
    ...rowMenuItems(row, {
      masked: view.masked,
      toggleMask: view.toggleMask,
      unmaskAll: view.unmaskAll,
      copyRow: view.copyRow,
    }),
    ...rowSelectionItems(ds.id, view, row),
    ...rowViewItems(ds, view, row),
    ...lookItems(ds, { kind: "rows", rows: targets }, looks),
    ...(readOnly
      ? []
      : rowEditItems({
          count: targets.length,
          insertRows: () => insertRowsAbove(ds.id, targets),
          deleteRows: () => {
            deleteRowsAt(ds.id, targets);
            if (view.selected.has(row)) view.clearRowSelection();
          },
          moveRows: (where) => {
            const now = moveWorksheetRows(ds.id, targets, where);
            if (now && view.selected.has(row)) view.setRowSelection(now);
          },
          setRowCount: () => void setRowCountDialog(ds),
        })),
  ];
}
