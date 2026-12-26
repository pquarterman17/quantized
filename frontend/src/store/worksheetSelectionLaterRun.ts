// Actions of `./worksheetSelection` that only lazy chunks call, moved verbatim (bundle diet slice 46).
// store/moreActionsLazy.ts is their eager proxy; callers import store/moreActionsReady.
import { dropWorksheetSelection } from "./worksheetSelection";
import type { AppState } from "./useApp";

type SliceSet = (partial: Partial<AppState> | ((s: AppState) => Partial<AppState>)) => void;
type SliceGet = () => AppState;

export type WorksheetSelectionLaterRun = Pick<AppState, "toggleWorksheetRowSelected" | "setWorksheetRowSelection">;

export function createWorksheetSelectionLaterRun(set: SliceSet, _get: SliceGet): WorksheetSelectionLaterRun {
  return {
    toggleWorksheetRowSelected: (windowId, datasetId, row) =>
      set((s) => {
        const cur = s.worksheetSelections[windowId];
        const rows0 = cur?.datasetId === datasetId ? cur.rows : [];
        const rows = rows0.includes(row)
          ? rows0.filter((r) => r !== row)
          : [...rows0, row].sort((a, b) => a - b);
        return {
          worksheetSelections: rows.length
            ? { ...s.worksheetSelections, [windowId]: { datasetId, rows } }
            : dropWorksheetSelection(s.worksheetSelections, windowId),
        };
      }),
    setWorksheetRowSelection: (windowId, datasetId, rows) =>
      set((s) => {
        const clean = [...new Set(rows)].sort((a, b) => a - b);
        return {
          worksheetSelections: clean.length
            ? { ...s.worksheetSelections, [windowId]: { datasetId, rows: clean } }
            : dropWorksheetSelection(s.worksheetSelections, windowId),
        };
      }),
  };
}
