// The Worksheet stage tab's container (WORKSHEET_PLAN item 3): thin and
// prop-driven — takes an explicit `datasetId` (never `useActiveDataset()` or
// another singleton-view read), delegates state to `useWorksheetView` and
// layout to the toolbar / filter bar / virtualized grid / sheet-tab-strip
// subtree.
//
// Stage D mount contract (item 11 — audited 2026-07-09): every module under
// `components/Stage/worksheet/` takes its dataset EXPLICITLY (a `datasetId`
// prop here, threaded down as a resolved `Dataset`/`DataStruct` everywhere
// below) and reads NO `useActiveDataset()` / `s.activeId` singleton anywhere
// in the subtree — grep-verified clean.
//
// MULTI_PLOT_PLAN item 17 (2026-07-10) promoted this component to a
// floatable MDI window kind (`kind:"worksheet"` —
// components/windows/DocumentWindow.tsx mounts it inside a PlotWindowFrame),
// which introduced a v1 wart GUI_INTERACTION #14 fixes: an optional
// `windowId` prop (the MDI window's id, threaded to `useWorksheetView`) gives
// each document window its OWN row selection, independent of every other
// worksheet window — including the Stage tab (`windowId` omitted) and any
// OTHER document window on the SAME dataset. The one deliberate exception is
// `useWorksheetView`'s `plotLinked`/gated `xKey`/`yKeys`: while this
// worksheet's dataset IS the live/focused plot's dataset, row selection and
// the column menu's X/Y-axis actions stay linked to it (WorksheetToolbar's
// "Linked to plot" badge makes that explicit) — never silent, never assumed.

import { useCallback, useEffect, useMemo, useRef, useState } from "react";

import { truncateReason } from "../../../lib/bookData";
import { hasOriginReportSheets } from "../../../lib/originTextColumns";
import { editRefusalNotice, isRederived } from "../../../lib/rederived";
import { withKeptFormulas } from "./keptFormulaView";
import { rangeCols, rangeRows } from "../../../lib/gridCursor";
import { publishSheetBlockOps } from "../../../lib/editTargets";
import { lazyRegion } from "../../../lib/lazyRegion";
import { onLoadFailure, runLazy } from "../../../lib/runLazy";
import { channelModelingType } from "../../../lib/modeling";
import type { Dataset } from "../../../lib/types";
import { warmCellEdit } from "../../../store/cellEdit";
import { warmRemoveFormula } from "../../../store/removeFormulaLazy";
import { consumeSetColumnValuesRequest, onSetColumnValuesRequest } from "../../../store/setColumnValuesRequest";
import { useApp } from "../../../store/useApp";
import GridViewport from "./GridViewport";
import HeaderEditor, { type HeaderEditTarget } from "./HeaderEditor";
import SheetTabs from "./SheetTabs";
import { useAddColumnRefusal } from "./useAddColumnRefusal";
import { useCellRules } from "./useCellRules";
import LookButton from "./LookButton";
import { lookSelectionOf } from "./lookScope";
import { useShowFormulas } from "./formulaView";
import { useColumnVisibility } from "./useColumnVisibility";
import { useGridCursor } from "./useGridCursor";
import { useMirrorBadges } from "./useMirrorBadges";
import { useRowReveal } from "./useRowReveal";
import { useSelectionStatsPublisher } from "./useSelectionStatsPublisher";
import { useWorksheetView } from "./useWorksheetView";
import DerivedWorksheetBanner from "./DerivedWorksheetBanner";
import WorksheetFilterBar from "./WorksheetFilterBar";
import { filterTimeHint } from "./worksheetRows";
import { useBookLoad } from "./useBookLoad";
import WorksheetMenus, { type WorksheetMenu } from "./WorksheetMenus";
import WorksheetToolbar from "./WorksheetToolbar";
import type { ScvTarget } from "../../../lib/setColumnValues";
import { isDeleteKey } from "../../../lib/deleteKey";
import { contiguousRowRange, rowRangeRefusal } from "../../../lib/rowRange";
import { extractRowsAsking } from "./extractRowsAskLaunch";
import { openWorksheetRowRange } from "../../../store/worksheetAnalysisHandoff";

// Every cell write below runs in the cell-edit bodies; this chunk finishes loading once they are in
// (bundle diet slice 32), so the grid never takes an edit before they are.
await warmCellEdit();
void warmRemoveFormula(); // Remove column (the first click waits on it if it is still loading)
const FindReplaceBar = lazyRegion(() => import("./FindReplaceBar"), "Worksheet");
const SetColumnValuesDialog = lazyRegion(() => import("./SetColumnValuesDialog"), "Set column values");
const TextToColumnsDialog = lazyRegion(() => import("./TextToColumnsDialog"), "Text to columns");
const NameBox = lazyRegion(() => import("../../workshops/namedranges/NameBox"), "Name box"); // named ranges (R4c)
/** "⇩ Export…": this sheet, or its selected rows in view order (lazy body). */
function exportSheet(ds: Dataset, rows: number[]): void {
  void runLazy("Loading export…", () => import("../../../commands/worksheetExport"))
    // A still-pending book shows preview rows, which name no real row: export it all.
    .then((m) => m.runExportWorksheet(useApp.getState, { ids: [ds.id], rows: ds.pending ? [] : rows }), onLoadFailure);
}

export interface WorksheetPaneProps {
  datasetId: string;
  /** GUI_INTERACTION #14: an MDI document window's id — omit for the Stage
   *  "Worksheet" tab (see useWorksheetView's doc for what this changes). */
  windowId?: string;
  /** false: no sheet/book strip (the layout's Data window picks its dataset itself). */
  sheetTabs?: boolean;
}

export default function WorksheetPane({ datasetId, windowId, sheetTabs = true }: WorksheetPaneProps) {
  const ds = useApp((s) => s.datasets.find((d) => d.id === datasetId));
  if (!ds) {
    return (
      <div className="qzk-sheet qzk-ds-meta" style={{ padding: 12 }}>
        Select a dataset
      </div>
    );
  }
  return <WorksheetPaneView ds={ds} windowId={windowId} sheetTabs={sheetTabs} />;
}

/** Split out from `WorksheetPane` so `useWorksheetView` (and every other hook
 *  below) is only ever called once a dataset is guaranteed to exist — hooks
 *  can't be called conditionally. */
function WorksheetPaneView({ ds, windowId, sheetTabs }: { ds: Dataset; windowId?: string; sheetTabs: boolean }) {
  const view = useWorksheetView(ds, windowId);
  const hasRanges = useApp((s) => s.namedRanges.length > 0);
  const shownProps = useMemo(() => withKeptFormulas(ds.columnProps, ds.colFormulas), [ds.columnProps, ds.colFormulas]); // + kept formulas, for the header
  const rowRangeBlock = useMemo(() => (view.selected.size ? contiguousRowRange(view.selected) : null), [view.selected]);
  const reveal = useRowReveal(ds, view, windowId);
  const mirrorBadges = useMirrorBadges(ds);
  const plotWindow = useApp((s) => (s.activeId === ds.id ? s.rowRange : undefined)); // the focused plot's row window on this sheet: a bar beside its rows
  // The right-click menus (./WorksheetMenus.tsx) and the header-row editor.
  const [menu, setMenu] = useState<WorksheetMenu | null>(null);
  const [headerEdit, setHeaderEdit] = useState<HeaderEditTarget | null>(null);
  const [scv, setScv] = useState<ScvTarget | null>(null); // Set Column Values (G3)
  const [textToCols, setTextToCols] = useState<string | null>(null); // Text to columns: the text column's short name
  const rootRef = useRef<HTMLDivElement>(null);
  // Data > Set Column Values… / the palette: a request made before this pane mounted is still pending.
  useEffect(() => {
    const open = () => {
      if (consumeSetColumnValuesRequest() && !ds.linkedCurves) setScv({ kind: "new" });
    };
    open();
    return onSetColumnValuesRequest(open);
  }, [ds.linkedCurves]);
  /** Open the header editor ON column `col`'s header cell. */
  const editHeader = (col: number) => {
    const cells = rootRef.current?.querySelectorAll<HTMLElement>("[data-col]") ?? [];
    const cell = [...cells].find((el) => el.dataset.col === String(col));
    const box = cell?.getBoundingClientRect();
    setHeaderEdit({ col, x: box?.left ?? 80, y: box?.bottom ?? 80 }); // just under the header
  };
  const colVis = useColumnVisibility(ds, view.selectedCols, view.clearColSelection);
  const addRefusal = useAddColumnRefusal(ds, useApp((s) => s.datasets), view.formula); // the formula bar's Add column, disabled as Set Column Values is
  const formulas = useShowFormulas(ds, windowId); // view only: formula cells draw their text (./formulaView.ts)
  const cursor = useGridCursor(ds, view, {
    onColumnMenu: (col, x, y) => setMenu({ kind: "col", target: col, x, y }),
    onCellMenu: (row, x, y, col) => setMenu({ kind: "cell", target: row, col, x, y }),
    onEditHeader: editHeader,
    // A live graph's sheet has no formula column (see WorksheetMenus): Ctrl+Q is inert there.
    onSetColumnValues: (col) => !ds.linkedCurves && setScv(col < 0 ? { kind: "new" } : { kind: "column", col }),
  });
  const blockOpsRef = useRef(cursor.blockOps);
  blockOpsRef.current = cursor.blockOps;
  useEffect(() => publishSheetBlockOps(rootRef.current, () => blockOpsRef.current), []); // Edit > Cut / Copy / Delete (lib/editTargets)
  const closeHeaderEdit = useCallback(() => setHeaderEdit(null), []);
  const [find, setFind] = useState<{ replace: boolean; tick: number } | null>(null);
  const closeFind = useCallback(() => setFind(null), []);
  const findSelection = useMemo(() => {
    if (cursor.range) return { rows: new Set(rangeRows(cursor.range, view.order)), cols: new Set(rangeCols(cursor.range, colVis.hiddenSet)) };
    return view.selected.size || view.selectedCols.size
      ? { rows: view.selected.size ? view.selected : new Set(view.order), cols: view.selectedCols.size ? view.selectedCols : new Set([-1, ...view.data.labels.keys()]) }
      : null;
  }, [cursor.range, colVis.hiddenSet, view.order, view.selected, view.selectedCols, view.data.labels]);
  useSelectionStatsPublisher(ds, view, findSelection); // Count / Sum / Mean / Min / Max in the status bar
  // Two scroll requests share the grid's `reveal` (useRowReveal, the cursor's moves): the newer wins.
  const [rowRevealFirst, setRowRevealFirst] = useState(false);
  useEffect(() => setRowRevealFirst(true), [reveal.target]);
  useEffect(() => setRowRevealFirst(false), [cursor.reveal]);

  // A still-lazy Origin book: fetch it and surface a failed fetch (./useBookLoad.ts).
  const failedReason = useBookLoad(ds);

  const openMenu = (kind: "col" | "row") => (target: number, e: React.MouseEvent) => {
    e.preventDefault();
    setMenu({ kind, target, x: e.clientX, y: e.clientY });
  };

  // MAIN #34 keyboard bindings. Scoped to the pane, not the window, so the
  // worksheet cannot hijack ⌘C while the user is copying from the plot or a
  // dialog. An active cell EDIT is left alone — the native input handles its
  // own clipboard, and stealing ⌘V there would paste a grid over a half-typed
  // number. The cell cursor (./useGridCursor.ts) takes the keys first; what it
  // leaves acts on the row × column selection.
  const onKeyDown = (e: React.KeyboardEvent) => {
    if ((e.ctrlKey || e.metaKey) && !e.altKey && !e.shiftKey && (e.key === "f" || e.key === "h")) {
      e.preventDefault();
      setFind((f) => ({ replace: e.key === "h" || (f?.replace ?? false), tick: (f?.tick ?? 0) + 1 }));
      return;
    }
    if (cursor.onKeyDown(e)) {
      e.preventDefault();
      return;
    }
    const target = e.target as HTMLElement | null;
    // SELECT included (review fix): the filter bar's <select>s use arrows
    // natively — same exemption set as useGlobalShortcuts' isEditing.
    if (target && (target.tagName === "INPUT" || target.tagName === "TEXTAREA" || target.tagName === "SELECT")) return;
    const accel = e.metaKey || e.ctrlKey;
    if (accel && e.key === "c") { e.preventDefault(); view.blockOps.copyBlock(); }
    else if (accel && e.key === "x") { e.preventDefault(); view.blockOps.cutBlock(); }
    else if (accel && e.key === "v") { e.preventDefault(); view.blockOps.pasteBlock(); }
    else if (accel && e.key === "d") { e.preventDefault(); view.blockOps.fillDown(); }
    else if (isDeleteKey(e)) {
      // Delete clears CONTENT, matching every spreadsheet. Removing rows is a
      // structural edit and stays an explicit button — one stray keypress
      // should not renumber the sheet. Retrospective-audit P1 fix: consumed
      // UNCONDITIONALLY — with no block selected (a Tab-focused toolbar
      // button or sheet tab), the unconsumed keystroke leaked to the global
      // handler and deleted a dataset the pane may not even display
      // (GUI_INTERACTION #14: a worksheet window can browse a non-active
      // dataset). Own the key; no-op when there's nothing to clear.
      e.preventDefault();
      if (view.blockOps.hasBlock) view.blockOps.clearBlock();
    }
    else if (e.key === "ArrowUp" || e.key === "ArrowDown") {
      // Without a cell cursor, unconsumed bare arrows on a focused toolbar
      // button/sheet tab stepped the GLOBAL active-dataset list
      // (retrospective audit). Consume them.
      e.preventDefault();
    }
  };

  return (
    <div className="qzk-sheet" onKeyDown={onKeyDown} tabIndex={-1} ref={rootRef}>
      <WorksheetToolbar
        formula={view.formula}
        colName={view.colName}
        setFormula={view.setFormula}
        setColName={view.setColName}
        onAddColumn={view.addColumn}
        addColumnPending={view.addColumnPending}
        addRefusal={addRefusal}
        showStats={view.showStats}
        onToggleStats={() => view.setShowStats((v) => !v)}
        onCopy={view.copyRows}
        onExport={() => exportSheet(ds, view.order.filter((r) => view.selected.has(r)))}
        blockOps={cursor.blockOps}
        maskedCount={view.masked.size}
        onUnmaskAll={view.unmaskAll}
        selectedCount={view.selectedCount}
        onExcludeSelected={view.excludeSelectedRows}
        onKeepOnlySelected={view.keepOnlySelectedRows}
        onClearSelection={view.clearRowSelection}
        onExtractSelected={view.extractSelected}
        onExtractAsk={() => extractRowsAsking(ds.id, view.selected)}
        rowRangeReason={rowRangeBlock && "reason" in rowRangeBlock ? rowRangeBlock.reason : null}
        onUseAsRowRange={(into) => openWorksheetRowRange(ds.id, view.selected, into)}
        vars={view.vars}
        selectedColCount={view.selectedCols.size}
        onPlotSelection={view.plotSelection}
        onAddSelectionToPlot={view.addSelectionToPlot}
        onOpenInGraphBuilder={view.openSelectionInGraphBuilder}
        onAnalyzeSelection={view.openSelectionInAnalysisCenter}
        onClearColSelection={view.clearColSelection}
        plotLinked={view.plotLinked}
        columnView={{ ...colVis.controls, sheet: { ds, showFormulas: formulas.on, toggleFormulas: formulas.toggle } }}
        look={<LookButton ds={ds} selection={lookSelectionOf(view, cursor.range, colVis.hiddenSet)} />}
      />

      {(hasRanges || cursor.range || view.selected.size > 0 || view.selectedCols.size > 0) && (
        <NameBox ds={ds} view={view} cursorRange={cursor.range} hidden={colVis.hiddenSet} onClearCursor={cursor.clear} windowId={windowId} />
      )}
      <WorksheetFilterBar
        xName={view.xName}
        labels={view.data.labels}
        filterCol={view.filterCol}
        filterOp={view.filterOp}
        filterV1={view.filterV1}
        filterV2={view.filterV2}
        setFilterCol={view.setFilterCol}
        setFilterOp={view.setFilterOp}
        setFilterV1={view.setFilterV1}
        setFilterV2={view.setFilterV2}
        filterActive={view.filterActive}
        keptCount={view.filtered.length}
        totalCount={view.data.time.length}
        maskedCount={view.masked.size}
        canExtract={view.canExtract}
        onExtract={view.extractSubset}
        time={filterTimeHint(ds, view)}
      />
      {find && (
        <FindReplaceBar
          ds={ds}
          order={view.order}
          writableCols={view.baseCount}
          selection={findSelection}
          replace={find.replace}
          focusTick={find.tick}
          onGoTo={cursor.goTo}
          hidden={colVis.hiddenSet}
          onClose={closeFind}
        />
      )}
      <DerivedWorksheetBanner ds={ds} />
      {ds.pending && !failedReason && (
        <div className="qzk-ds-meta" style={{ padding: "4px 8px", color: "var(--text-faint)" }}>
          Loading full data ({ds.pending.rows} rows × {ds.pending.cols} channels) — showing a preview
          for now.
        </div>
      )}
      {ds.pending && failedReason && (
        <div className="qzk-ds-meta" role="status" style={{ padding: "4px 8px", color: "var(--danger)" }}>
          Could not load the full data ({ds.pending.rows} rows × {ds.pending.cols} channels): {truncateReason(failedReason)}. Showing
          the preview rows only; re-import the file to load the rest.
        </div>
      )}
      {view.err && (
        <div className="qzk-ds-meta" role="alert" style={{ padding: "4px 8px", color: "var(--danger)", whiteSpace: "normal" }}>
          {view.err}
        </div>
      )}
      {reveal.notice && (
        <div className="qzk-ds-meta" style={{ padding: "4px 8px", color: "var(--text-faint)" }}>
          {reveal.notice}
        </div>
      )}
      {hasOriginReportSheets(ds.data) && (
        <div className="qzk-helptext" style={{ padding: "4px 8px", color: "var(--text-faint)" }}>
          This sheet has Origin report-sheet columns not shown here — see Inspector › Origin provenance.
        </div>
      )}

      <GridViewport
        data={view.data}
        xName={view.xName}
        xUnit={view.xUnit}
        order={view.order}
        masked={view.masked}
        filteredOut={view.filteredOut}
        selected={view.selected}
        channelRoles={view.channelRoles}
        columnDesignations={ds.columnDesignations}
        sortMark={view.sortMark}
        selectedCols={view.selectedCols}
        // A row-number or header click switches to whole-line selection.
        onToggleColSelect={(c) => (cursor.clear(), view.toggleColSelected(c))}
        onSelectColRange={(cols) => (cursor.clear(), view.setColSelection(cols))}
        onToggleSelect={(r) => (cursor.clear(), view.toggleRowSelected(r))}
        onSelectRange={(rows) => (cursor.clear(), view.setRowSelection(rows))}
        onEditCell={view.onEditCell}
        onEditCategoricalCell={(row, col, label) => useApp.getState().setCategoricalCell(ds.id, row, col, label)}
        baseCount={view.baseCount}
        onRemoveFormula={view.onRemoveFormula}
        formulaErrors={ds.formulaErrors}
        mirrors={mirrorBadges}
        plotRows={plotWindow && !rowRangeRefusal(plotWindow, ds.data.time.length) ? plotWindow : null}
        showStats={view.showStats}
        colStats={view.colStats}
        statsErr={view.statsErr}
        onHeaderContext={openMenu("col")}
        onTextHeaderContext={(name, e) => {
          e.preventDefault();
          setMenu({ kind: "text", name, x: e.clientX, y: e.clientY });
        }}
        onRowContext={openMenu("row")}
        textCols={view.textCols}
        colWidths={view.colWidths}
        onResizeCol={view.setColWidth}
        onResizeEnd={view.commitColWidths}
        rowView={view}
        onAutofitCol={view.autofitCol}
        modelingTypeOf={(col) => channelModelingType(ds, col)}
        channelTypes={ds.channelTypes}
        onChangeChannelType={isRederived(ds) ? undefined : (col, t) => useApp.getState().setChannelType(ds.id, col, t)}
        readOnly={isRederived(ds) && editRefusalNotice(ds)}
        reveal={(rowRevealFirst ? reveal.target : cursor.reveal) ?? reveal.target}
        cursor={cursor.grid}
        columnProps={shownProps}
        onHeaderDoubleClick={isRederived(ds) ? undefined : (col) => editHeader(col)}
        hiddenCols={colVis.hiddenSet}
        frozenCols={colVis.frozen}
        onShowCols={colVis.controls.show}
        tintOf={useCellRules(ds)}
        formulaText={formulas.cells}
      />

      <WorksheetMenus
        ds={ds}
        view={view}
        menu={menu}
        onClose={() => setMenu(null)}
        onEditHeader={editHeader}
        onSetColumnValues={setScv}
        onTextToColumns={setTextToCols}
        colView={colVis.controls}
        blockOps={cursor.blockOps}
        look={lookSelectionOf(view, cursor.range, colVis.hiddenSet)}
      />
      {scv && <SetColumnValuesDialog ds={ds} target={scv} xName={view.xName} onClose={() => setScv(null)} />}
      {textToCols && <TextToColumnsDialog ds={ds} textName={textToCols} onClose={() => setTextToCols(null)} />}
      {headerEdit && (
        <HeaderEditor
          key={headerEdit.col}
          ds={ds}
          target={headerEdit}
          xName={view.xName}
          xUnit={view.xUnit}
          onClose={closeHeaderEdit}
        />
      )}

      {sheetTabs && <SheetTabs datasetId={ds.id} />}
    </div>
  );
}
