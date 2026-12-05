// Where the worksheet's cell cursor is, published for the Insert menu (it has no way into the grid's own state): one imperative cell per
// sheet id, written by the worksheet pane when its cursor moves and read once by the Insert > Graph into sheet command. Not store state:
// no render ever depends on it. Only the LAST published sheet is kept, so it can never name a cell of a sheet that is no longer shown.

let last: { id: string; row: number; col: number } | null = null;

/** The cursor's anchor cell (source row, channel; -1 is X) on sheet `id`, or null (`id` null: the cursor left). */
export function publishSheetCursor(id: string | null, cell: { row: number; col: number } | null): void {
  last = id !== null && cell ? { id, row: cell.row, col: cell.col } : null;
}

/** The published cell when it is on sheet `id`. */
export function readSheetCursor(id: string): { row: number; col: number } | null {
  return last && last.id === id ? { row: last.row, col: last.col } : null;
}
