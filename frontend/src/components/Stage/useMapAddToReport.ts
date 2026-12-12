// The map's "Add to report": loads components/Stage/mapReportSend.ts on first use and hands it a reader of
// the map's CURRENT export arguments (the latest render's), so the send can tell whether the map it named
// before its dialog is still the one on screen afterwards.

import { useRef } from "react";

import { onLoadFailure, runLazy } from "../../lib/runLazy";
import { useApp } from "../../store/useApp";
import type { RunMapExportArgs } from "./mapFigureExport";

export function useMapAddToReport(windowId: string | undefined, datasetId: string | null, args: () => RunMapExportArgs): () => void {
  const latest = useRef(args);
  latest.current = args;
  return () => void runLazy("Loading report tools…", () => import("./mapReportSend")).then(
    (m) => m.sendMapToReport(useApp.getState, () => latest.current(), { windowId: windowId ?? null, datasetId }),
    onLoadFailure,
  );
}
