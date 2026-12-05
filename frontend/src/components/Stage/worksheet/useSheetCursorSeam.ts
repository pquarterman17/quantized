// Publishes the cell cursor's top-left cell for the Insert > Graph into sheet command (lib/sheetCursor.ts), and withdraws it when the pane
// unmounts or the cursor clears.

import { useEffect } from "react";

import type { CellRange } from "../../../lib/gridCursor";
import { publishSheetCursor } from "../../../lib/sheetCursor";

export function useSheetCursorSeam(id: string, range: CellRange | null, order: readonly number[]): void {
  useEffect(() => {
    if (!range) return publishSheetCursor(null, null);
    const pos = Math.min(range.anchor.pos, range.focus.pos);
    const row = order[pos];
    publishSheetCursor(id, row === undefined ? null : { row, col: Math.min(range.anchor.col, range.focus.col) });
    return () => publishSheetCursor(null, null);
  }, [id, range, order]);
}
