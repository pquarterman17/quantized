// Actions of `./reportsFigureDocs` that only lazy chunks call, moved verbatim (bundle diet slice 46).
// store/moreActionsLazy.ts is their eager proxy; callers import store/moreActionsReady.
import type { ReportEntry } from "../lib/report";
import { nextReportId } from "./idSeq";
import type { AppState } from "./useApp";

type SliceSet = (partial: Partial<AppState> | ((s: AppState) => Partial<AppState>)) => void;
type SliceGet = () => AppState;

export type ReportsFigureDocsLaterRun = Pick<AppState, "addReport" | "updateReportSheet">;

export function createReportsFigureDocsLaterRun(set: SliceSet, get: SliceGet): ReportsFigureDocsLaterRun {
  return {
    // Report sheets (#36). Adding opens the viewer on the new report so the
    // producing workshop's "→ Report" lands somewhere visible immediately.
    // Its own undo step (undo audit): without one, Ctrl+Z after a send
    // reverted the PREVIOUS edit and took the new report with it.
    addReport: (name, report, datasetId) => (get().recordHistory("add report"),
      set((s) => {
        const entry: ReportEntry = {
          id: nextReportId(),
          name,
          datasetId: datasetId ?? null,
          report,
        };
        return {
          reports: [...s.reports, entry],
          openReportId: entry.id,
          status: `report "${name}" created`,
        };
      })),
    updateReportSheet: (id, edit, label) => {
      const entry = get().reports.find((r) => r.id === id);
      const report = entry ? edit(entry.report) : null;
      if (!report) return false;
      get().recordHistory(label);
      set((s) => ({ reports: s.reports.map((r) => (r.id === id ? { ...r, report } : r)) }));
      return true;
    },
  };
}
