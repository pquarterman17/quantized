// The results log's ONE hook (lib/projectNotes.ts): every producer appends to `analysisResults`, so the log watches that list for a
// result that was not there before instead of hooking each panel. The body is lazy (store/projectNotesRun.ts `logNewResults`).

import { runLazy } from "../lib/runLazy";
import { useApp } from "./useApp";

/** Start watching; returns the stop function. */
export function watchResultsLog(): () => void {
  return useApp.subscribe((s, p) => {
    // A new id in the list, not a longer list: a producer that replaces a result adds one as it removes one.
    if (s.analysisResults !== p.analysisResults && s.analysisResults.some((r) => !p.analysisResults.some((o) => o.id === r.id))) {
      void runLazy("Logging the result…", () => import("./projectNotesRun")).then((m) => m.logNewResults(s.analysisResults, p.analysisResults));
    }
  });
}
