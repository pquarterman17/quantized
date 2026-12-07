// The worksheet's column visibility commands as menu items (Hide / Show /
// Freeze), shared by the toolbar's "Columns" button and the column header's
// right-click menu. Pure: the controls object is supplied by
// ./useColumnVisibility.ts, so this is testable without rendering.
//
// Everything here is VIEW-only (lib/worksheetColumnView.ts): a hidden column
// still exists, can still be plotted, and formulas still reference it.

import type { ContextMenuItem } from "../../overlays/ContextMenu";
import type { SheetViewControls } from "./sheetViewItems";

export interface ColumnViewControls {
  /** Every value column's label (index = column). */
  labels: readonly string[];
  /** Hidden columns, ascending. */
  hidden: readonly number[];
  /** How many leading columns are frozen. */
  frozen: number;
  /** The selected value columns (X excluded), ascending. */
  selected: readonly number[];
  hide: (cols: readonly number[]) => void;
  /** Show `cols`, or every hidden column when omitted. */
  show: (cols?: readonly number[]) => void;
  /** Freeze columns 0..col. */
  freezeThrough: (col: number) => void;
  unfreeze: () => void;
  /** Column width... (a number field) for these columns, -1 the X column. */
  widthDialog?: (cols: readonly number[]) => void;
  /** The worksheet-level entries (Show formulas, column list, protection), loaded when the menu opens. */
  sheet?: SheetViewControls;
}

const plural = (n: number, w: string) => `${n} ${w}${n === 1 ? "" : "s"}`;

/** The Hide / Show / Freeze items. `target` is a right-clicked header's
 *  columns (the selection when it is part of it); without one (the toolbar) the
 *  selected columns are the target. */
export function columnViewItems(c: ColumnViewControls, target?: readonly number[]): ContextMenuItem[] {
  const cols = (target ?? c.selected).filter((k) => k >= 0 && !c.hidden.includes(k));
  const last = cols.length ? cols[cols.length - 1] : -1;
  // A header right-click already names its column: when that is the X column
  // (col -1, never hideable and always pinned) say so, not "select a column".
  const onX = target !== undefined && target.length > 0 && target.every((k) => k < 0);
  const noHide = onX ? "the X column is always shown" : "select a column first";
  const noFreeze = onX ? "the X column is always pinned" : "select a column first";
  const items: ContextMenuItem[] = [
    {
      label: cols.length > 1 ? `Hide ${cols.length} columns` : "Hide column",
      disabled: cols.length === 0,
      title: cols.length === 0 ? noHide : "View only — hidden columns can still be plotted and used in formulas",
      run: () => c.hide(cols),
    },
    {
      label: c.hidden.length ? `Show all columns (${c.hidden.length} hidden)` : "Show all columns",
      disabled: c.hidden.length === 0,
      title: c.hidden.length === 0 ? "no columns are hidden" : undefined,
      run: () => c.show(),
    },
  ];
  if (c.hidden.length) {
    items.push({
      label: `Hidden columns (${c.hidden.length})`,
      submenu: c.hidden.map((k) => ({ label: `Show ${c.labels[k] ?? `column ${k + 1}`}`, run: () => c.show([k]) })),
    });
  }
  const sized = (target ?? [-1, ...c.selected]).filter((k) => k < 0 || !c.hidden.includes(k));
  if (c.widthDialog) {
    const set = c.widthDialog;
    items.push({
      label: sized.length > 1 ? `Column width… (${sized.length} columns)` : "Column width…",
      disabled: sized.length === 0,
      title: sized.length === 0 ? "select a column first" : "Set the width in pixels, for every selected column at once; saved with the sheet",
      run: () => set(sized),
    });
  }
  items.push(
    { separator: true },
    {
      label: last >= 0 ? `Freeze through "${c.labels[last] ?? last + 1}"` : "Freeze through column",
      disabled: last < 0,
      title: last < 0 ? noFreeze : "Keep the X column and every column up to this one in view while scrolling sideways",
      run: () => c.freezeThrough(last),
    },
    {
      label: c.frozen ? `Unfreeze columns (first ${plural(c.frozen, "column")})` : "Unfreeze columns",
      disabled: c.frozen === 0,
      title: c.frozen === 0 ? "no columns are frozen" : undefined,
      run: c.unfreeze,
    },
  );
  return items;
}
