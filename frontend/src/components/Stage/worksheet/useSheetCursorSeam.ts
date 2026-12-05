// Puts the cell cursor's top-left cell into the store (`sheetCursor`: session only) for the Insert > Graph into sheet command, and clears it when the
// pane unmounts or the cursor clears.

import { useEffect } from "react";

import type { CellRange } from "../../../lib/gridCursor";
import { useApp } from "../../../store/useApp";

export function useSheetCursorSeam(id: string, range: CellRange | null, order: readonly number[]): void {
  useEffect(() => {
    const put = (c: { id: string; row: number; col: number } | null) => useApp.setState({ sheetCursor: c });
    if (!range) return put(null);
    const pos = Math.min(range.anchor.pos, range.focus.pos);
    const row = order[pos];
    put(row === undefined ? null : { id, row, col: Math.min(range.anchor.col, range.focus.col) });
    return () => put(null);
  }, [id, range, order]);
}
