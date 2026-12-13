// "Go to source" for a report block that recorded where it came from (`block.source`, written by "Add to report" for a map
// window or a saved-result chart). Resolved against the live store every time: a source that is gone is reported with the
// reason and the control stays disabled, never opened as something else. Lazy (report viewer only).

import { STAGE_MAP_KEY } from "../lib/mapExportBridge";
import type { ReportFigureSource } from "../lib/report";
import { useApp } from "./useApp";

export type SourceTarget = { ok: true; label: string; go: () => void } | { ok: false; reason: string };

export function resolveSource(source: ReportFigureSource): SourceTarget {
  const s = useApp.getState();
  if (source.kind === "analysis-result") {
    if (!s.analysisResults.some((r) => r.id === source.id)) return { ok: false, reason: `the saved result "${source.name}" no longer exists` };
    return { ok: true, label: "Open result", go: () => useApp.setState({ openAnalysisResultId: source.id }) };
  }
  if (source.id === STAGE_MAP_KEY) {
    const ds = source.datasetId ? s.datasets.find((d) => d.id === source.datasetId) : undefined;
    if (!ds) return { ok: false, reason: `the worksheet behind the map "${source.name}" no longer exists` };
    return { ok: true, label: "Open map", go: () => { s.setActive(ds.id); s.setStageTab("map"); } };
  }
  const win = s.plotWindows.find((w) => w.id === source.id && w.kind === "map");
  if (!win) return { ok: false, reason: `the map window "${source.name}" was closed` };
  return { ok: true, label: "Open map", go: () => s.focusWindow(win.id) };
}
