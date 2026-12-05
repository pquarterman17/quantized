// One worksheet grid data row (WORKSHEET_PLAN item 2): the row-number gutter
// (pinned, click to select / shift-click a range / right-click for the row menu), the
// pinned x cell, then the windowed slice of value/computed cells interleaved
// with (item 8) any read-only Origin text cells at THEIR OWN file-order
// position (worksheet audit follow-up, `textLayout` — same grouping
// GridHeader renders, so columns line up). Double-click a cell to edit
// (Enter/blur commits, Escape cancels via
// `cellEdit`); computed (formula) and text columns are read-only. Mask (#50)
// / global-filter (#53) / row-selection styling is applied from booleans the
// container derives via lib/rowstate ONLY — this component just renders what
// it's handed. Column-selection highlight (item 6) shades the pinned x cell
// and any selected value cell in this row, matching the header's highlight.
//
// P1.6b item 7: a categorical cell (`catLevels(col)` non-null) displays its
// LEVEL LABEL, never the raw numeric code, and edits through a level-picker
// `<select>` instead of the plain numeric `<input>` — see `catCell`'s doc
// below for the pick/extend affordance, and its own doc for why PICKING an
// option commits by CODE (`onEditCell`) while TYPING a new one commits by
// LABEL (`onEditCategoricalCell`, the store's `setCategoricalCell` pick/
// extend/clear decision) — two different callbacks on purpose, not
// redundant ones.

import clsx from "clsx";
import { type CSSProperties, Fragment, useState } from "react";

import { labelForCode } from "../../../lib/categorical";
import type { TextColumn } from "../../../lib/originTextColumns";
import type { ColumnAria } from "../../../lib/worksheetColumnView";
import type { CellTint } from "../../../lib/worksheetRules";
import { REDERIVED_EDIT_NOTICE } from "../../../lib/rederived";
import { fmtCell, type CellFormatter } from "./cellFormat";
import type { TextColumnLayout } from "./textColumns";
import type { CellEditApi } from "./useCellEdit";
import TextCell from "./GridTextCell";
import MergedCellBox from "./MergedCellBox";
import type { MergeDraw } from "./useCellMerges";

/** Sentinel `<select>` value meaning "type a new level": reserved, checked as an exact `<option value>`, never parsed from level text. */
const ADD_NEW = "__new__";
const NO_FROZEN: number[] = [];
const lookStyle = (s: CSSProperties | undefined, selected: boolean): CSSProperties => (s && selected ? { fontWeight: s.fontWeight, fontStyle: s.fontStyle, textAlign: s.textAlign } : s ?? {});

export interface GridRowProps {
  r: number; // original row index
  time: number[];
  values: number[][];
  visibleCols: number[];
  leadingSpacer: number;
  trailingSpacer: number;
  colWidth: number;
  /** Per-column width (MAIN_PLAN #3) — resized columns differ from the
   *  uniform `colWidth`, which text columns keep. -1 = the pinned x column. */
  widthOf: (col: number) => number;
  gutterWidth: number;
  rowHeight: number;
  baseCount: number;
  isMasked: boolean;
  isFilteredOut: boolean;
  isSelected: boolean;
  selectedCols: Set<number>;
  onRowNumClick: (r: number, e: React.MouseEvent) => void;
  onRowContext?: (row: number, e: React.MouseEvent) => void;
  cellEdit: CellEditApi;
  /** Read-only Origin text columns (item 8), positioned by file order — see
   *  module doc above and textColumns.ts. */
  textLayout: TextColumnLayout;
  /** P1.6b: a column's level table, or `null` when it isn't categorical.
   *  Optional so every existing caller/test (plain numeric grids) is
   *  unaffected — omitting it renders every column the old numeric way. */
  catLevels?: (col: number) => string[] | null;
  /** P1.6b: commit a categorical cell's TYPED label (the "+ Add new
   *  level…" text box only) — see module doc. NOT used for picking an
   *  EXISTING option; that commits by CODE via `onEditCell` below
   *  (adversarial review P1: two levels differing only by case, e.g.
   *  "pass"/"PASS", are only unambiguous by INDEX — re-deriving the code
   *  from the picked label text through a case-insensitive match would
   *  silently resolve to the WRONG one). */
  onEditCategoricalCell?: (row: number, col: number, label: string) => void;
  /** The plain numeric cell committer (GridViewport's own `onEditCell`,
   *  forwarded through) — the categorical picker's "pick an existing
   *  option" path uses THIS, passing the option's own index directly,
   *  rather than going through `onEditCategoricalCell`'s label-based
   *  (case-insensitive) resolution. Required whenever `catLevels` is
   *  supplied; every existing caller/test that omits `catLevels` never
   *  reads it. */
  onEditCell?: (row: number, col: number, value: number, text?: string) => void;
  /** Every cell is read-only: the dataset is re-derived by the recalc (lib/rederived.ts). */
  readOnly?: boolean | string;
  /** A column's header name (-1 = x), which names the cell editor with its
   *  row ("A, row 3"); the editors have no visible label of their own. */
  colName?: (col: number) => string;
  /** A column's number formatter (-1 = x): GridViewport's per-column
   *  precision (cellFormat.gridFormatters). Omitted: fmtCell. */
  fmtOf?: (col: number) => CellFormatter;
  /** The grid's cell cursor (./useGridCursor.ts), all optional together:
   *  this row's DISPLAY position, each cell's cursor/range mark and DOM id
   *  (the grid's aria-activedescendant), and the pointer handlers. */
  cursor?: GridRowCursor;
  /** The blank entry row under the data: empty cells you can type into. */
  entry?: boolean;
  /** Pinned (frozen) value columns, left to right, and each one's sticky
   *  `left` (lib/worksheetColumnView.ts): drawn before the windowed run. */
  frozenCols?: number[];
  frozenLeft?: (col: number) => number;
  /** True column numbers (`aria-colindex`), set while some column is hidden so
   *  a screen reader still says which column a cell is. */
  colPos?: ColumnAria;
  /** Conditional-format tint per cell; a selected or cursor cell keeps its selection colour. */
  tintOf?: CellTint;
  /** Cell look (lib/cellLooks.ts): under the conditional tint; a selected cell keeps its selection colour. */
  lookOf?: (col: number, row: number) => CSSProperties | undefined;
  /** The cell-notes sidecar `{ [col]: { [row]: text } }` (lib/cellNotes.ts): a noted cell shows a corner mark and the note on hover. */
  notes?: Record<string, Record<string, string>>;
  /** The masked-cells sidecar `{ [col]: [number | "" per row] }` (lib/cellMask.ts): a masked cell (blank in the data) shows its number struck through. */
  masked?: Record<string, (number | string)[]>;
  /** A column's missing-value codes (lib/missingCodes.ts): a masked cell holding one shows it greyed (a code cell), not struck. */
  codeOf?: (col: number) => readonly (number | string)[] | undefined;
  /** A complex column's cell as text, "a + bi" (`full`: at full precision, for the editor), or undefined for any other column (lib/complexColumn.ts). */
  complexOf?: (col: number, row: number, full?: boolean) => string | undefined;
  /** Hidden rows between the row above and this one (W27): drawn as a gap mark on the row number. */
  hiddenBefore?: number;
  /** The row is inside the focused plot's row window: a bar beside its number (ROW_RANGE_CONTRACT 3.4). */
  inWindow?: boolean;
  /** The merged block a cell of this row belongs to (lib/cellMerges.ts): covered cells show no value, one cell draws the block. */
  mergeOf?: (col: number) => MergeDraw | undefined;
}

export interface GridRowCursor {
  pos: number;
  mark: (pos: number, col: number) => "cursor" | "range" | null;
  cellId: (pos: number, col: number) => string;
  onCellDown: (pos: number, col: number, e: React.MouseEvent) => void;
  onCellEnter: (pos: number, col: number, e: React.MouseEvent) => void;
  /** Right-click on a data cell: the cell menu (Cut / Copy / Paste / Clear). */
  onCellContext?: (pos: number, col: number, e: React.MouseEvent) => void;
  /** Double-click on a locked cell (computed, mirror, read-only sheet): says why it cannot be edited. */
  onLockedEdit?: (pos: number, col: number) => void;
}

export default function GridRow({
  r,
  time,
  values,
  visibleCols,
  leadingSpacer,
  trailingSpacer,
  colWidth,
  widthOf,
  gutterWidth,
  rowHeight,
  baseCount,
  isMasked,
  isFilteredOut,
  isSelected,
  selectedCols,
  onRowNumClick,
  onRowContext,
  cellEdit,
  textLayout,
  catLevels,
  onEditCategoricalCell,
  onEditCell,
  readOnly = false,
  colName = (col) => (col < 0 ? "x" : `column ${col + 1}`),
  fmtOf,
  cursor,
  entry = false,
  frozenCols = NO_FROZEN,
  frozenLeft = () => 0,
  colPos,
  tintOf, lookOf,
  notes,
  masked,
  codeOf,
  complexOf,
  hiddenBefore = 0,
  inWindow = false,
  mergeOf,
}: GridRowProps) {
  const editorName = (col: number) => `${colName(col)}, row ${r + 1}`;
  const rowTitle = isMasked
    ? "excluded row"
    : isFilteredOut
      ? "dropped by data filter"
      : "click to select · shift-click a range · right-click for row actions (mask, exclude, row range)";
  const gutterTitle = inWindow ? `${rowTitle} · in the plot's row window` : rowTitle;

  // Only ONE cell in the whole grid ever edits at a time (`cellEdit.target`
  // is grid-global — GridViewport owns one `useCellEdit`), so this row-local
  // "typing a new level" toggle is safe: only the row that actually has an
  // editing categorical cell will ever set it, every other row's copy stays
  // false and unused.
  const [addingNew, setAddingNew] = useState(false);

  /** P1.6b's categorical cell editor: pick an existing level (commits
   *  immediately, matching a plain select's usual feel) or "+ Add new
   *  level…" to switch into a text box (Enter commits the typed text,
   *  Escape backs out to the picker without losing the edit entirely).
   *
   *  PICKING an option commits by its own INDEX, via the plain numeric
   *  `onEditCell` — never by re-deriving the code from the picked label
   *  text (adversarial review P1: `setCategoricalCell`'s label resolution
   *  is case-INSENSITIVE, so two levels differing only by case, e.g.
   *  "pass"/"PASS", would silently collapse onto whichever sorts first —
   *  the <select> itself already disambiguates them by DOM `<option>`
   *  identity, so the fix is to never throw that information away). TYPING
   *  a new label still goes through `onEditCategoricalCell` (the store's
   *  pick/extend/clear decision) — case-insensitive matching there is
   *  correct and wanted: it's how a stray-case retype of an existing level
   *  avoids creating a near-duplicate. */
  const catCell = (col: number, levels: string[], code: number) => {
    const currentIndex =
      Number.isInteger(code) && code >= 0 && code < levels.length ? String(code) : "";
    if (addingNew) {
      const commitTyped = (label: string) => {
        onEditCategoricalCell?.(r, col, label);
        setAddingNew(false);
        cellEdit.cancel();
      };
      return (
        <input
          className="qz-input qzk-cell-edit"
          aria-label={`New level, ${editorName(col)}`}
          autoFocus
          value={cellEdit.draft}
          onChange={(e) => cellEdit.setDraft(e.target.value)}
          onBlur={() => commitTyped(cellEdit.draft)}
          onKeyDown={(e) => {
            if (e.key === "Enter") commitTyped(cellEdit.draft);
            if (e.key === "Escape") setAddingNew(false); // back to the picker, still editing
          }}
        />
      );
    }
    return (
      <select
        className="qz-select qzk-cell-edit"
        aria-label={editorName(col)}
        autoFocus
        value={currentIndex}
        onChange={(e) => {
          if (e.target.value === ADD_NEW) {
            cellEdit.setDraft("");
            setAddingNew(true);
            return;
          }
          // "" (— missing —) -> NaN; otherwise the picked option's own
          // index -> that EXACT code, by construction always valid.
          onEditCell?.(r, col, e.target.value === "" ? Number.NaN : Number(e.target.value));
          cellEdit.cancel();
        }}
        onKeyDown={(e) => e.key === "Escape" && cellEdit.cancel()}
      >
        <option value="">— missing —</option>
        {levels.map((l, idx) => (
          <option key={idx} value={idx}>
            {l}
          </option>
        ))}
        <option value={ADD_NEW}>+ Add new level…</option>
      </select>
    );
  };

  // `pinnedLeft`: the x column only (sticky). A column-selected cell shades like its header (accent-soft).
  const cell = (col: number, value: number | undefined, pinnedLeft?: number) => {
    const computed = col >= baseCount; // col -1 (x) and base channels are editable
    const locked = computed || readOnly;
    const editing = !locked && cellEdit.isEditing(r, col);
    const colSelected = selectedCols.has(col);
    const levels = catLevels?.(col) ?? null; // the grid's callback hides a computed column's table, but a mirror's
    const mark = cursor?.mark(cursor.pos, col) ?? null;
    const note = notes?.[col]?.[r];
    const sidecar = col >= 0 && !entry ? masked?.[col]?.[r] : undefined;
    const blank = Number.isNaN(value ?? Number.NaN); // a mask or a text counts only while its cell is blank
    const hidden = typeof sidecar === "number" && blank ? sidecar : undefined;
    const text = (typeof sidecar === "string" && sidecar !== "" && blank ? sidecar : undefined) ?? (col >= 0 && !entry ? complexOf?.(col, r) : undefined); // a Text or Text and numbers cell (lib/cellText.ts), or a complex one
    const isCode = hidden !== undefined && !!codeOf?.(col)?.includes(hidden);
    const merge = editing || entry ? undefined : mergeOf?.(col);
    const tint = !colSelected && !mark && !entry && !levels && col >= 0 ? tintOf?.(col, value) : undefined;
    return (
      <div
        key={col}
        role="gridcell"
        id={cursor?.cellId(cursor.pos, col)}
        aria-colindex={colPos ? (col < 0 ? 2 : colPos.value[col]) : undefined}
        aria-selected={cursor ? mark !== null : undefined}
        className={clsx("qzk-grid-cell", mark === "cursor" && "qzk-cell-cursor", mark && "qzk-cell-range", note && "qzk-has-note", hidden !== undefined && (isCode ? "qzk-cell-code" : "qzk-cell-masked"), text !== undefined && "qzk-cell-text")}
        aria-description={note}
        onMouseDown={cursor && ((e) => cursor.onCellDown(cursor.pos, col, e))}
        onMouseEnter={cursor && ((e) => cursor.onCellEnter(cursor.pos, col, e))}
        onContextMenu={cursor?.onCellContext && ((e) => cursor.onCellContext?.(cursor.pos, col, e))}
        style={{
          width: widthOf(col),
          flexShrink: 0,
          color: computed ? "var(--text-dim)" : undefined,
          ...(colSelected ? { background: "var(--accent-soft)" } : {}),
          ...(pinnedLeft != null
            ? { position: "sticky" as const, left: pinnedLeft, zIndex: 2, background: colSelected || mark ? "var(--accent-soft)" : "var(--surface-0)", ...(col >= 0 && col === frozenCols[frozenCols.length - 1] ? { boxShadow: "2px 0 0 var(--accent)" } : {}) }
            : {}),
          ...(entry ? {} : lookStyle(lookOf?.(col, r), colSelected || mark !== null)),
          ...(tint ? { background: tint } : {}),
          ...(merge?.box ? { overflow: "visible", ...(pinnedLeft == null ? { position: "relative" as const } : {}) } : {}),
        }}
        onDoubleClick={
          locked
            ? cursor?.onLockedEdit && (() => cursor.onLockedEdit?.(cursor.pos, col))
            : () => {
                setAddingNew(false); // a fresh double-click always opens the picker, not a stale text box
                cellEdit.startEdit(r, col, value, undefined, complexOf?.(col, r, true) ?? text);
              }
        }
        title={note ?? (isCode ? "missing: this number is the column's missing-value code, left out of plots, fits and statistics (Missing-value code… removes the code)" : hidden !== undefined ? "masked: left out of plots, fits and statistics (right-click > Unmask cell)" : computed ? "computed column — edit the formula" : readOnly ? (typeof readOnly === "string" ? readOnly : REDERIVED_EDIT_NOTICE) : entry ? "type to add a row" : "type or double-click to edit")}
      >
        {editing && levels ? (
          catCell(col, levels, value ?? Number.NaN)
        ) : editing ? (
          <input
            className="qz-input qzk-cell-edit"
            aria-label={editorName(col)}
            autoFocus
            value={cellEdit.draft}
            onChange={(e) => cellEdit.setDraft(e.target.value)}
            // A refused (non-numeric) draft is dropped on blur: the cell keeps
            // its value and the status line says why.
            onBlur={() => {
              if (cellEdit.isEditing(r, col) && !cellEdit.commit()) cellEdit.cancel();
            }}
            onKeyDown={(e) => {
              if (cellEdit.onKey) return cellEdit.onKey(e);
              if (e.key === "Enter") cellEdit.commit();
              if (e.key === "Escape") cellEdit.cancel();
            }}
          />
        ) : entry ? (
          ""
        ) : merge ? (
          merge.box ? <MergedCellBox box={merge.box} source={{ time, values, catLevels, masked, complexOf, fmtOf }} selected={colSelected || mark !== null} look={lookStyle(lookOf?.(merge.box.col, merge.box.row), false)} /> : null
        ) : levels ? (
          labelForCode(levels, value ?? Number.NaN) ?? "—"
        ) : text !== undefined ? (
          text
        ) : (
          (fmtOf?.(col) ?? fmtCell)(hidden ?? value, r)
        )}
      </div>
    );
  };

  const textCell = (t: TextColumn) => <TextCell key={`text-${t.shortName}`} t={t} r={r} width={colWidth} colindex={colPos?.text[t.shortName]} look={lookStyle(lookOf?.(-99, r), false)} />;

  return (
    <div
      role="row"
      className={clsx("qzk-grid-row", entry && "qzk-grid-entry", hiddenBefore > 0 && "qzk-row-gap")}
      data-hidden-before={hiddenBefore > 0 ? hiddenBefore : undefined}
      title={hiddenBefore > 0 ? `${hiddenBefore} hidden row${hiddenBefore === 1 ? "" : "s"} above (right-click a row > Show all rows)` : undefined}
      onContextMenu={onRowContext ? (e) => onRowContext(r, e) : undefined}
      style={{
        height: rowHeight,
        ...(isMasked ? { opacity: 0.4, textDecoration: "line-through" } : {}),
        ...(isFilteredOut ? { opacity: 0.5, fontStyle: "italic" } : {}),
        ...(isSelected ? { background: "var(--accent-soft)" } : {}),
      }}
    >
      <div
        role="rowheader"
        className={clsx("qzk-grid-cell qzk-grid-rownum", inWindow && "qzk-rownum-win")}
        style={{
          position: "sticky",
          left: 0,
          zIndex: 2,
          width: gutterWidth,
          flexShrink: 0,
          ...(isSelected ? { color: "var(--accent)", fontWeight: 600 } : {}),
        }}
        aria-colindex={colPos ? 1 : undefined}
        title={gutterTitle}
        onClick={(e) => onRowNumClick(r, e)}
      >
        {r + 1}
      </div>
      {cell(-1, time[r], gutterWidth)}
      {textLayout.before.map(textCell)}
      {frozenCols.map((c) => cell(c, values[r]?.[c], frozenLeft(c)))}
      {frozenCols.length > 0 && textLayout.after(frozenCols[frozenCols.length - 1]).map(textCell)}
      {leadingSpacer > 0 && <div style={{ width: leadingSpacer, flexShrink: 0 }} aria-hidden="true" />}
      {visibleCols.map((c) => (
        <Fragment key={c}>
          {cell(c, values[r]?.[c])}
          {textLayout.after(c).map(textCell)}
        </Fragment>
      ))}
      {trailingSpacer > 0 && <div style={{ width: trailingSpacer, flexShrink: 0 }} aria-hidden="true" />}
      {textLayout.trailing.map(textCell)}
    </div>
  );
}
