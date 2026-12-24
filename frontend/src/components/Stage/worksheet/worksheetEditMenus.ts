// The worksheet's STRUCTURE menu entries — Origin's column and row commands
// (Insert / Add New Column / Delete / Move, edit the header rows, Set Column
// Values, the display format, Sort Worksheet, Fill Column With and Set Row
// Count; Insert / Delete / Move rows). Pure builders over an explicit context, like
// ./worksheetMenuModel.ts; WorksheetMenus.tsx appends them to those menus and
// supplies the callbacks (store/worksheetColumns.ts, store/moveRows.ts, and
// the dialogs in ./worksheetDialogs.ts).

import type { FillSpec } from "../../../lib/fillSeries";
import type { ContextMenuItem } from "../../overlays/ContextMenu";
import type { RowMove } from "../../../store/moveRows";

export type ColumnMove = "left" | "right" | "first" | "last";

export interface ColumnEditContext {
  /** Value columns before the computed ones; `col >= baseCount` is computed. */
  baseCount: number;
  /** The columns the command acts on (the selection, or the clicked one). */
  targets: number[];
  editHeader: (col: number) => void;
  setColumnValues: (col: number) => void;
  numberFormat: () => void;
  /** User-parameter uses (lib/userParams.ts); absent = the entries are hidden. */
  legendFromParams?: () => void;
  orderByParam?: () => void;
  insertColumn: (col: number) => void;
  addColumn: () => void;
  deleteColumns: () => void;
  moveColumn: (col: number, where: ColumnMove) => void;
  sortWorksheet: () => void;
  /** Sort the columns by a label row (absent = the entry is hidden). */
  sortColumns?: () => void;
  /** Fill Column With (G12) the target columns. */
  fill: (kind: FillSpec["kind"]) => void;
  setRowCount: () => void;
  /** Set sampling interval (the X column's even steps; absent = the entry is hidden). */
  samplingInterval?: () => void;
}

const FILL_KINDS: [FillSpec["kind"], string][] = [
  ["rownum", "Row numbers"],
  ["linear", "Linear sequence…"],
  ["uniform", "Uniform random numbers…"],
  ["normal", "Normal random numbers…"],
];

/** The structure section of a column header's menu (`col` -1 = X). */
export function columnEditItems(col: number, ctx: ColumnEditContext): ContextMenuItem[] {
  const computed = col >= ctx.baseCount;
  const movable = col >= 0 && !computed;
  const n = ctx.targets.length;
  const why = col < 0 ? "the X column stays first" : "a computed column's place follows its formula order";
  return [
    { separator: true },
    { label: "Edit Long Name / Units / Comments…", shortcutLabel: "⇧F2", run: () => ctx.editHeader(col) },
    { label: computed ? "Set column values… (edit formula)" : "Set column values…", run: () => ctx.setColumnValues(col) },
    {
      label: "Fill column with",
      disabled: computed,
      title: computed ? "a computed column is its formula's — use Set column values" : undefined,
      submenu: FILL_KINDS.map(([kind, label]) => ({ label, run: () => ctx.fill(kind) })),
    },
    ...(ctx.samplingInterval ? [{ label: "Set sampling interval…", title: "Write the X column as a first X plus a step per row (Origin's Set Sampling Interval).", run: ctx.samplingInterval }] : []),
    { label: n > 1 ? `Format ${n} columns…` : "Format column…", title: "Show the column as a number in a chosen notation, or as a date, a time of day, a month or a weekday.", run: ctx.numberFormat },
    ...(ctx.legendFromParams && col >= 0
      ? [{ label: n > 1 ? `Legend labels from parameters (${n} columns)…` : "Legend label from parameters…", run: ctx.legendFromParams }]
      : []),
    ...(ctx.orderByParam && col >= 0 ? [{ label: "Order curves by parameter…", run: ctx.orderByParam }] : []),
    { separator: true },
    { label: "Insert column", title: "Insert a blank column to the left of this one", run: () => ctx.insertColumn(col) },
    { label: "Add new column", title: "Append a blank column after the last data column", run: ctx.addColumn },
    {
      label: n > 1 ? `Delete ${n} columns` : "Delete column",
      danger: !(n === 1 && col < 0), // a disabled item is not styled as a live danger
      disabled: n === 1 && col < 0,
      title: n === 1 && col < 0 ? "the X column can't be deleted — Set As X another column first" : undefined,
      run: ctx.deleteColumns,
    },
    {
      label: "Move column",
      disabled: !movable,
      title: movable ? undefined : why,
      submenu: (
        [
          ["left", "Move left"],
          ["right", "Move right"],
          ["first", "Move to first"],
          ["last", "Move to last"],
        ] as const
      ).map(([where, label]) => ({ label, run: () => ctx.moveColumn(col, where) })),
    },
    ...(ctx.sortColumns
      ? [{ label: n > 1 ? `Sort ${n} columns by label…` : "Sort columns by label…", title: "Reorder columns by Long Name, Units, Comments or a user parameter (one undo step)", run: ctx.sortColumns }]
      : []),
    { separator: true },
    { label: "Sort worksheet…", title: "Sort every row by one or more columns (one undo step)", run: ctx.sortWorksheet },
    { label: "Set row count…", title: "Add blank rows at the end, or cut the rows past a count", run: ctx.setRowCount },
  ];
}

export interface RowEditContext {
  /** The rows the command acts on (the selection, or the clicked one). */
  count: number;
  insertRows: () => void;
  deleteRows: () => void;
  moveRows: (where: RowMove) => void;
  setRowCount: () => void;
}

/** The structure section of a row number's menu. */
export function rowEditItems(ctx: RowEditContext): ContextMenuItem[] {
  const rows = ctx.count === 1 ? "row" : `${ctx.count} rows`;
  return [
    { separator: true },
    { label: `Insert ${rows} above`, run: ctx.insertRows },
    // N8: the destructive row is set apart from the insert above it.
    { separator: true },
    { label: `Delete ${rows}`, danger: true, run: ctx.deleteRows },
    {
      label: ctx.count === 1 ? "Move row" : "Move rows",
      submenu: (
        [
          ["up", "Move up"],
          ["down", "Move down"],
          ["top", "Move to top"],
          ["bottom", "Move to bottom"],
        ] as const
      ).map(([where, label]) => ({ label, run: () => ctx.moveRows(where) })),
    },
    { label: "Set row count…", run: ctx.setRowCount },
  ];
}
