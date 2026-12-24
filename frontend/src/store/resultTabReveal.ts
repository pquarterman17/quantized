// Opening the result or report that is ALREADY open changes no state, so its
// dock tab would stay behind another. This watches clicks and Enter on the
// Library: a row naming the open result or report reveals that tab.

import { useApp } from "./useApp";

export function watchResultRows(reveal: (toolId: "analysis-result" | "report") => void): () => void {
  const onOpen = (e: Event) => {
    if (e.type === "keydown" && (e as KeyboardEvent).key !== "Enter") return;
    const row = (e.target as Element | null)?.closest?.(".qzk-library [role=treeitem], .qzk-library button");
    if (!row) return;
    // After the row's own handler has opened it.
    setTimeout(() => {
      const s = useApp.getState();
      const result = s.analysisResults.find((r) => r.id === s.openAnalysisResultId)?.name;
      const report = s.reports.find((r) => r.id === s.openReportId)?.name;
      if (result && row.textContent?.includes(result)) reveal("analysis-result");
      if (report && row.textContent?.includes(report)) reveal("report");
    }, 0);
  };
  const events = ["click", "keydown"] as const;
  for (const type of events) document.addEventListener(type, onOpen, true); // own-document: main-only (the Library is only in the main window)
  return () => {
    for (const type of events) document.removeEventListener(type, onOpen, true); // own-document: main-only (the Library is only in the main window)
  };
}
