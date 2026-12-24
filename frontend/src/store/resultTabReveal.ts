// Opening the result or report that is ALREADY open changes no state, so its
// dock tab would stay behind another. This watches clicks and Enter on the
// Library: the row OF the open result or report reveals that tab.

import { useApp } from "./useApp";

export function watchResultRows(reveal: (toolId: "analysis-result" | "report") => void): () => void {
  const onOpen = (e: Event) => {
    if (e.type === "keydown" && (e as KeyboardEvent).key !== "Enter") return;
    // By the row's node key, never its text: a worksheet named after a result is not that result.
    const key = (e.target as Element | null)?.closest?.(".qzk-library [data-lib-row]")?.getAttribute("data-lib-row");
    if (!key) return;
    // After the row's own handler has opened it.
    setTimeout(() => {
      const s = useApp.getState();
      if (key === `analysis-result:${s.openAnalysisResultId}`) reveal("analysis-result");
      if (key === `report:${s.openReportId}`) reveal("report");
    }, 0);
  };
  const events = ["click", "keydown"] as const;
  for (const type of events) document.addEventListener(type, onOpen, true); // own-document: main-only (the Library is only in the main window)
  return () => {
    for (const type of events) document.removeEventListener(type, onOpen, true); // own-document: main-only (the Library is only in the main window)
  };
}
