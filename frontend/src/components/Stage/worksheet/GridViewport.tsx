// The worksheet's virtualized data grid (WORKSHEET_PLAN item 2): kills the old
// WorksheetTable's `MAX_ROWS = 500` cap with a hand-rolled, div-based ARIA
// grid. Fixed row height (read once from the `--row-h` density token) +
// uniform column width (key decision 1) let lib/gridwindow compute the
// visible-plus-overscan row/column range from pure arithmetic — no per-item
// measurement. A leading + trailing spacer on each axis (in normal document
// flow, no absolute positioning) keeps the scroll container's native content
// size correct regardless of where the window currently sits; the row-number
// gutter and x column are pinned via `position: sticky` alongside the sticky
// header row, the same mechanism the old `<table><th>` used, just applied per
// cell instead of relying on `<thead>`. jsdom measures a 0-size viewport, so
// `computeAxisWindow`'s degenerate fallback renders a generous fixed window —
// every existing test dataset (a handful of rows/columns) still renders in
// full (key decision 2).
//
// Column-selection click handling (item 6) mirrors the row-number click
// handler below exactly: a local `colAnchor` tracks the last plain/ctrl click
// for shift-range extension. Text columns (item 8) are unvirtualized — always
// rendered in full, never part of the row/column windowing math — but
// POSITIONED per the file's own column order, not always trailing (`useTextColumnLayout`).
import { useCallback, useMemo, useRef } from "react";

import { categoricalLevels } from "../../../lib/categorical";
import type { TextColumn } from "../../../lib/originTextColumns";
import {
  computeAxisWindow,
  DEFAULT_COL_WIDTH,
  DEFAULT_FALLBACK_ROWS,
  gutterWidthFor,
  DEFAULT_ROW_OVERSCAN,
} from "../../../lib/gridwindow";
import type { OriginDesignation } from "../../../lib/columnmeta";
import type { ColumnProps } from "../../../lib/columnProps";
import { headNote } from "./keptFormulaView";
import type { MirrorStatus } from "../../../lib/mirrorColumn";
import type { CellTint } from "../../../lib/worksheetRules";
import type { CalcResult, ChannelRole, DataStruct, ModelingType } from "../../../lib/types";
import GridHeader from "./GridHeader";
import { shortNames } from "../../../lib/columnShortNames";
import type { LabelHeaderProps } from "./useLabelHeader";
import { gridFormatters, useFormatEpoch } from "./cellFormat";
import { withFormulaText, type FormulaText } from "./formulaView";
import type { CellFx } from "./cellFormulaView";
import { CELL_MASK_KEY } from "../../../lib/cellMask";
import { typeOfFor, useCellExtras } from "./useCellExtras";
import { useRowBand } from "./useRowBand";
import { useCellMerges } from "./useCellMerges";
import { NO_ROW_VIEW, type RowView } from "./useRowView";
import { CELL_NOTES_KEY } from "../../../lib/rowSidecars";
import { useCellLooks } from "./useCellLooks";
import GridRow from "./GridRow";
import type { GridRowCursor, GridRowProps } from "./gridRowProps";
import GridStatsFooter from "./GridStatsFooter";
import { timeColumnWidth, useColumnKinds } from "./useColumnKinds";
import { useCellEdit, type CellEditApi } from "./useCellEdit";
import { useLineSelect } from "./useLineSelect";
import { useColResize } from "./useColResize";
import { useGridScroll } from "./useGridScroll";
import { useColumnMarks, useGridColumnAxis } from "./useGridColumnAxis";
import { useGridReveal } from "./useGridReveal";
import { useTextColumnLayout } from "./useTextColumnLayout";

const NO_COLS: ReadonlySet<number> = new Set();

export interface GridViewportProps extends LabelHeaderProps {
  data: DataStruct;
  xName: string;
  xUnit: string;
  /** Display order (post local-filter + sort) of ORIGINAL row indices. */
  order: number[];
  masked: Set<number>;
  filteredOut: Set<number>;
  selected: Set<number>;
  channelRoles: Record<number, ChannelRole>;
  /** The user's "Set As" overrides, for the header badges (GridHeader). */
  columnDesignations?: Record<number, OriginDesignation>;
  sortMark: (col: number) => string;
  selectedCols: Set<number>;
  onToggleColSelect: (col: number) => void;
  onSelectColRange: (cols: number[]) => void;
  onToggleSelect: (r: number) => void;
  onSelectRange: (rows: number[]) => void;
  onEditCell: (row: number, col: number, value: number, text?: string) => void;
  /** P1.6b item 7: commit a categorical cell's picked/typed LABEL (GridRow explains why it is not `onEditCell`); optional. */
  onEditCategoricalCell?: (row: number, col: number, label: string) => void;
  /** Channels at index >= baseCount are computed (formula) columns. */
  baseCount: number;
  onRemoveFormula: (index: number) => void;
  /** PR K (K5b): per-column error state for a failing computed column, keyed
   *  by name (`Dataset.formulaErrors`) — surfaced as a header badge. */
  formulaErrors?: Record<string, string>;
  /** Link status of the mirror columns, by column index (GridHeader badge). */
  mirrors?: Record<number, MirrorStatus>;
  /** The focused plot's row window on this sheet (0-based, inclusive), when it fits: its rows get a gutter bar. */
  plotRows?: { from: number; to: number } | null;
  showStats: boolean;
  colStats: (CalcResult | null)[] | null;
  statsErr: boolean;
  onHeaderContext?: (col: number, e: React.MouseEvent) => void;
  onTextHeaderContext?: (name: string, e: React.MouseEvent) => void;
  onRowContext?: (row: number, e: React.MouseEvent) => void;
  /** Read-only Origin text columns (item 8) — see module doc above. */
  textCols: TextColumn[];
  /** Per-column width overrides (MAIN_PLAN #3), keyed by column index (-1 =
   *  the pinned x column). Saved with the sheet (`Dataset.columnProps[col].width`), owned by useWorksheetView; empty →
   *  the uniform-width fast path (windowing is one divide, no offsets). */
  colWidths?: Record<number, number>;
  /** Live width update during a header-edge drag. */
  onResizeCol?: (col: number, width: number) => void;
  /** The drag ended after moving: save the width. */
  onResizeEnd?: () => void;
  /** Double-click a header edge: autofit the column to a content sample. */
  onAutofitCol?: (col: number) => void;
  /** P1.6b item 6 — see GridHeader's doc; all three optional together (omitted: no badge). */
  modelingTypeOf?: (col: number) => ModelingType;
  channelTypes?: Record<number, ModelingType>;
  onChangeChannelType?: (col: number, t: ModelingType | null) => void;
  /** Every cell is read-only: the dataset is re-derived by the recalc (lib/rederived.ts). */
  readOnly?: boolean | string;
  /** Scroll a DISPLAY row (index into `order`) — and a column, if given — into
   *  view, once per `key` (see ./useRowReveal.ts). */
  reveal?: GridReveal | null;
  /** The cell cursor (./useGridCursor.ts): omitted, the grid has none and
   *  edits on double-click only (every pre-cursor caller/test). */
  cursor?: GridCursorProps;
  /** User display formats per column (`Dataset.columnProps`). */
  columnProps?: Record<number, ColumnProps>;
  /** Double-click a header: the Long Name / Units / Comments editor. */
  onHeaderDoubleClick?: (col: number, e: React.MouseEvent) => void;
  /** Worksheet view (lib/worksheetColumnView.ts): hidden columns are not drawn; the first `frozenCols` stay pinned;
   *  `onShowCols` un-hides a run from the header's marker. */
  hiddenCols?: ReadonlySet<number>;
  /** Hidden source rows (gap marks) and the frozen display-row count (W27, W31). */
  rowView?: Pick<RowView, "hiddenRows" | "frozenRows">;
  frozenCols?: number;
  onShowCols?: (cols: number[]) => void;
  tintOf?: CellTint; // conditional format (lib/worksheetRules.ts)
  formulaText?: Record<number, FormulaText>; // Show formulas (./formulaView.ts): formula columns draw this text instead of their values
  fx?: CellFx; // cell formulas: a corner mark, errors, and their text under Show formulas (./cellFormulaView.ts)
}

/** What the cursor hook hands the grid: the per-cell marks and handlers
 *  (GridRow's `cursor`, minus the row position the grid supplies), the shared
 *  cell editor, the grid's ARIA wiring, and the blank entry row. */
export interface GridCursorProps extends Omit<GridRowCursor, "pos"> {
  cellEdit: CellEditApi;
  gridId: string;
  label: string;
  activeCellId?: string;
  /** Show the blank entry row under the data (original index below). */
  entryRow: boolean;
  entryRowIndex: number;
}

export interface GridReveal {
  pos: number;
  /** A channel index, or a text column's short name. */
  column?: number | string;
  key: number;
}

export default function GridViewport({
  data,
  xName,
  xUnit,
  order,
  masked,
  filteredOut,
  selected,
  channelRoles,
  columnDesignations,
  sortMark,
  selectedCols,
  onToggleColSelect,
  onSelectColRange,
  onToggleSelect,
  onSelectRange,
  onEditCell,
  onEditCategoricalCell,
  baseCount,
  onRemoveFormula,
  formulaErrors,
  mirrors,
  plotRows,
  showStats,
  colStats,
  statsErr,
  onHeaderContext,
  onTextHeaderContext,
  onRowContext,
  textCols,
  colWidths = {},
  onResizeCol = () => {},
  onResizeEnd,
  onAutofitCol = () => {},
  modelingTypeOf,
  channelTypes,
  onChangeChannelType,
  readOnly,
  reveal,
  cursor,
  columnProps,
  onHeaderDoubleClick,
  hiddenCols = NO_COLS,
  rowView = NO_ROW_VIEW,
  frozenCols = 0,
  onShowCols,
  tintOf,
  formulaText,
  fx,
  labelView,
  onEditLabel,
}: GridViewportProps) {
  const scrollRef = useRef<HTMLDivElement>(null);
  const looks = useCellLooks(data.metadata);
  const { scroll, setScroll, metrics, onScroll } = useGridScroll(scrollRef);
  const { onRowNumClick, onHeaderClick } = useLineSelect(
    order,
    { toggle: onToggleSelect, range: onSelectRange },
    { toggle: onToggleColSelect, range: onSelectColRange },
  );
  const kindOf = useColumnKinds(data, columnProps); // dates, times, months and weekdays show and edit as such
  const ownCellEdit = useCellEdit(onEditCell, undefined, kindOf, typeOfFor(data, columnProps));
  const cellEdit = cursor?.cellEdit ?? ownCellEdit;
  const epoch = useFormatEpoch(); const fmtOf = useMemo(() => gridFormatters(data.time, data.values, columnProps, kindOf), [data.time, data.values, columnProps, kindOf, epoch]); // eslint-disable-line react-hooks/exhaustive-deps -- epoch: Numbers prefs rebuild the cell text
  const shorts = useMemo(() => shortNames(columnProps, data.labels.length), [columnProps, data.labels.length]); // short names (lib/columnShortNames.ts)
  const shownFmt = useMemo(() => withFormulaText(fmtOf, formulaText), [fmtOf, formulaText]);
  const { tally, complexOf } = useCellExtras(data, columnProps, shownFmt); // text and code counts for the footer, a complex cell as text
  const [colWidth, colCount] = [DEFAULT_COL_WIDTH, data.labels.length];
  const gutterWidth = gutterWidthFor(data.time.length + 1); // the ORIGINAL row numbers: a filter leaves them large
  // Per-column widths (MAIN_PLAN #3): resized columns override the default; -1 (x) too.
  // A date X needs room for "2026-03-01 12:00:00" (audit #7) until the user sizes it.
  const widthOf = (c: number) => colWidths[c] ?? timeColumnWidth(kindOf(c)) ?? colWidth;
  const colResize = useColResize(widthOf, onResizeCol, onResizeEnd);
  // Hidden/frozen columns and the windowed run over the rest (./useGridColumnAxis.ts).
  const axis = useGridColumnAxis({
    colCount,
    hidden: hiddenCols,
    frozen: frozenCols,
    xWidth: widthOf(-1),
    colWidths,
    scrollLeft: scroll.left,
    viewportWidth: metrics.width,
    gutterWidth,
  });
  const { visibleCols, leadingSpacer: leadingColSpacer, trailingSpacer: trailingColSpacer, frozenCols: pinnedCols } = axis;
  const rowCount = order.length + (cursor?.entryRow ? 1 : 0);
  const rowWindow = computeAxisWindow(scroll.top, metrics.height, rowCount, {
    itemSize: metrics.rowHeight,
    overscan: DEFAULT_ROW_OVERSCAN,
    fallbackCount: DEFAULT_FALLBACK_ROWS,
  });

  const band = useRowBand(scrollRef, order, rowView.frozenRows, rowView.hiddenRows, rowWindow, metrics.rowHeight);
  const visibleRows = order.slice(band.from, Math.min(rowWindow.end, order.length));
  const leadingRowSpacer = band.leading;
  const trailingRowSpacer = (rowCount - rowWindow.end) * metrics.rowHeight;
  const { anchors: textAnchors, layout: textLayout } = useTextColumnLayout(data, textCols, visibleCols, hiddenCols, pinnedCols);
  const { runs, colPos } = useColumnMarks(colCount, hiddenCols, textCols, textAnchors);

  // Reveal (store/worksheetReveal.ts): scroll once per request key (./useGridReveal.ts).
  useGridReveal({ scrollRef, reveal, band, textCols, textAnchors, colCount, colWidth, colWidths, axis, hiddenCols, pinnedCols, setScroll });

  // The blank entry row (cursor.entryRow) renders at display position
  // `order.length`, past every data row; it has no original row yet.
  const pinnedSet = useMemo(() => new Set(pinnedCols), [pinnedCols]);
  const renderedCols = useMemo(() => [...pinnedCols, ...visibleCols], [pinnedCols, visibleCols]);
  const textBetween = useCallback((c: number) => textLayout.after(c).length > 0, [textLayout]);
  const merges = useCellMerges({ metadata: data.metadata, order, hiddenRows: rowView.hiddenRows, hiddenCols, textBetween, renderedCols, pinned: pinnedSet, widthOf, rowHeight: metrics.rowHeight, firstPos: band.from });
  const entryPos = order.length;
  const rowAt = (pos: number, r: number, entry: boolean) => (
    <GridRow
      key={entry ? "entry" : r}
      r={r}
      time={data.time}
      values={data.values}
      visibleCols={visibleCols}
      leadingSpacer={leadingColSpacer}
      trailingSpacer={trailingColSpacer}
      colWidth={colWidth}
      widthOf={widthOf}
      gutterWidth={gutterWidth}
      rowHeight={metrics.rowHeight}
      baseCount={baseCount}
      isMasked={masked.has(r)}
      isFilteredOut={!masked.has(r) && filteredOut.has(r)}
      isSelected={selected.has(r)}
      selectedCols={selectedCols}
      onRowNumClick={onRowNumClick}
      onRowContext={onRowContext}
      cellEdit={cellEdit}
      readOnly={readOnly}
      textLayout={textLayout}
      catLevels={(col) => (formulaText?.[col] !== undefined || (col >= baseCount && !mirrors?.[col]) ? null : categoricalLevels(data, col))} // a mirror shows its source's labels
      onEditCategoricalCell={onEditCategoricalCell}
      onEditCell={onEditCell}
      colName={(col) => (col < 0 ? xName : data.labels[col] ?? `column ${col + 1}`)}
      fmtOf={shownFmt}
      cursor={cursor && { pos, ...cursor }}
      entry={entry}
      frozenCols={pinnedCols}
      frozenLeft={axis.frozenLeft}
      colPos={colPos}
      tintOf={tintOf}
      lookOf={looks.of}
      notes={data.metadata?.[CELL_NOTES_KEY] as GridRowProps["notes"]}
      fx={fx}
      masked={data.metadata?.[CELL_MASK_KEY] as GridRowProps["masked"]}
      codeOf={(c) => columnProps?.[c]?.missing}
      complexOf={complexOf}
      hiddenBefore={entry ? 0 : band.gapOf(pos, r)}
      inWindow={!entry && !!plotRows && r >= plotRows.from && r <= plotRows.to}
      mergeOf={merges.drawn.length ? (col) => merges.of(r, pos, col) : undefined}
    />
  );

  return (
    <div
      className="qzk-grid"
      ref={scrollRef}
      onScroll={onScroll}
      role="grid"
      id={cursor?.gridId}
      aria-label={cursor?.label}
      aria-multiselectable={cursor ? true : undefined}
      aria-colcount={colPos?.count}
      aria-activedescendant={cursor?.activeCellId}
      tabIndex={cursor ? 0 : undefined}
    >
      <GridHeader
        data={data}
        xName={xName}
        xUnit={xUnit}
        channelRoles={channelRoles}
        columnDesignations={columnDesignations}
        baseCount={baseCount}
        formulaErrors={formulaErrors}
        mirrors={mirrors}
        kindOf={kindOf}
        visibleCols={visibleCols}
        leadingSpacer={leadingColSpacer}
        trailingSpacer={trailingColSpacer}
        colWidth={colWidth}
        widthOf={widthOf}
        gutterWidth={gutterWidth}
        sortMark={sortMark}
        selectedCols={selectedCols}
        onHeaderClick={onHeaderClick}
        onResizeStart={colResize.startResize}
        onAutofitCol={onAutofitCol}
        onRemoveFormula={onRemoveFormula}
        onHeaderContext={onHeaderContext}
        onTextHeaderContext={onTextHeaderContext}
        textLayout={textLayout}
        modelingTypeOf={modelingTypeOf}
        channelTypes={channelTypes}
        onChangeChannelType={onChangeChannelType}
        onHeaderDoubleClick={onHeaderDoubleClick}
        commentOf={(c) => headNote(columnProps?.[c])}
        labelView={labelView}
        onEditLabel={onEditLabel}
        shortOf={(c) => shorts.get(c)}
        frozenCols={pinnedCols}
        frozenLeft={axis.frozenLeft}
        hiddenRuns={runs}
        onShowCols={onShowCols}
        colPos={colPos}
      />
      {merges.hidden > 0 && <div style={{ position: "sticky", bottom: 0, left: 0, height: 0, zIndex: 3 }}><div className="qzk-merge-note" role="status" style={{ position: "absolute", left: 0, bottom: 0, padding: "2px 10px", fontSize: "var(--font-size-xs)", background: "var(--surface-2)", color: "var(--text-dim)" }}>{merges.hidden} merged block{merges.hidden === 1 ? " is" : "s are"} hidden: the current sort, filter or hidden column separates {merges.hidden === 1 ? "its" : "their"} cells.</div></div>}
      {band.frozen((pos, r) => rowAt(pos, r, false))}
      {leadingRowSpacer > 0 && <div style={{ height: leadingRowSpacer }} aria-hidden="true" />}
      {visibleRows.map((r, i) => rowAt(band.from + i, r, false))}
      {cursor?.entryRow && rowWindow.end > entryPos && rowAt(entryPos, cursor.entryRowIndex, true)}
      {trailingRowSpacer > 0 && <div style={{ height: trailingRowSpacer }} aria-hidden="true" />}
      {showStats && (
        <GridStatsFooter
          channelRoles={channelRoles}
          colStats={colStats}
          statsErr={statsErr}
          visibleCols={visibleCols}
          leadingSpacer={leadingColSpacer}
          trailingSpacer={trailingColSpacer}
          colWidth={colWidth}
          widthOf={widthOf}
          gutterWidth={gutterWidth}
          rowHeight={metrics.rowHeight}
          textLayout={textLayout}
          frozenCols={pinnedCols}
          frozenLeft={axis.frozenLeft} kindOf={kindOf} tally={tally}
        />
      )}
    </div>
  );
}
