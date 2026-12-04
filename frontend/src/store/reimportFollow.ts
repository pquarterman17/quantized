// Live graphs and layer insets follow a column-changing re-import by label (moved out of store/reimport.ts under its
// size pin; the contract is the doc of `followReimportedColumns` below).

import { layerSourcesPatch } from "../lib/graphLayerRemap";
import type { DataStruct, Dataset } from "../lib/types";
import type { ReimportMerge } from "./reimport";
import type { AppState } from "./useApp";
import { plotWindowView, syncPlotWindow } from "./windowDocuments";

/** Live graphs' curves that read `ds` follow a column-changing re-import by
 *  LABEL (never by index); a column that vanished or whose label is ambiguous
 *  leaves its curve empty (-1). Applied to the SAME patch as the dataset swap,
 *  so the watcher never assembles a graph from shifted indices. */
export function followReimportedColumns(
  patch: Partial<AppState>,
  ds: Dataset,
  fresh: DataStruct,
  follow: ReimportMerge["follow"],
  s: AppState,
): Partial<AppState> {
  const remapped = follow && patch.datasets ? follow.remapLinkedCurvesByLabel(patch.datasets, ds.id, ds.data.labels, fresh.labels) : null;
  const out = remapped ? { ...patch, datasets: remapped } : patch;
  // Graph layers' inset curves follow by the same label rule (lib/graphLayerRemap.ts).
  return follow
    ? {
        ...out,
        ...layerSourcesPatch(
          { layers: s.layers, plotWindows: out.plotWindows ?? s.plotWindows, editableFigures: out.editableFigures ?? s.editableFigures },
          ds.id,
          follow.moveByLabel(ds.data.labels, fresh.labels),
          { view: plotWindowView, sync: (w, v) => syncPlotWindow(w, v) },
        ),
      }
    : out;
}
