// What a worksheet remembers about how it is LAID OUT, saved with the sheet (`Dataset.sheetView`, round-trips
// the .dwk): the width of each column, the rows the user hid, and how many rows are frozen at the top. View only:
// no value, plot, fit or export reads it, so a release that does not know the field loses the layout and never a
// number (a safe drop, `workspaceForwardCompat.ts`).
//
// `colWidths` is keyed by column like every channel-indexed field (-1 is the X column), so a column insert, delete
// or move remaps it through `lib/channelRemap.remapDatasetChannels`. Hidden and frozen COLUMNS stay where they
// were (`Dataset.hiddenCols`, `frozenCols`, `lib/worksheetColumnView.ts`).

import { clampColWidth } from "./gridwindow";


export interface SheetView {
  /** Pixels by column, -1 the X column. */
  colWidths?: Record<number, number>;
}

// `Dataset.sheetView` is declared HERE (module augmentation) rather than in lib/types.ts, which sits at its size pin.
declare module "./types" {
  interface Dataset {
    /** The sheet's saved layout (view only). */
    sheetView?: SheetView;
  }
}

/** `view` with `colWidths` replaced (a column set to `null` is removed); an emptied view is `undefined`. */
export function withColWidths(view: SheetView | undefined, widths: Readonly<Record<number, number | null>>): SheetView | undefined {
  const colWidths: Record<number, number> = { ...view?.colWidths };
  for (const [k, w] of Object.entries(widths)) {
    if (w === null) delete colWidths[Number(k)];
    else colWidths[Number(k)] = clampColWidth(w);
  }
  const next: SheetView = { ...view };
  if (Object.keys(colWidths).length) next.colWidths = colWidths;
  else delete next.colWidths;
  return Object.keys(next).length ? next : undefined;
}

/** Load-time sanitizer: integer keys in `[-1, width)` with a finite width, clamped. `undefined` when nothing valid remains. */
export function sanitizeSheetView(raw: unknown, width: number): SheetView | undefined {
  if (!raw || typeof raw !== "object" || Array.isArray(raw)) return undefined;
  const widths: Record<number, number | null> = {};
  const colWidths = (raw as { colWidths?: unknown }).colWidths;
  if (colWidths && typeof colWidths === "object" && !Array.isArray(colWidths)) {
    for (const [k, w] of Object.entries(colWidths as Record<string, unknown>)) {
      const c = Number(k);
      if (Number.isInteger(c) && c >= -1 && c < width && typeof w === "number" && Number.isFinite(w)) widths[c] = w;
    }
  }
  return withColWidths(undefined, widths);
}
