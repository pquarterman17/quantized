// A spatial page's per-panel row windows on screen (ROW_RANGE_CONTRACT 3.6): the panels re-pointed at their cut sheets
// (`lib/panelRowRanges.windowSpatialSheets`, the one function "Export page" calls too), the hygiene that drops a window whose
// panel is gone, and the double-click that opens a panel's popup. A page with no window of its own renders exactly as before.

import { useCallback, useEffect, useMemo } from "react";
import type { MouseEvent } from "react";

import type { Composition } from "../../lib/composition";
import { panelRangeKey, windowSpatialSheets, type WindowedSpatial } from "../../lib/panelRowRanges";
import type { SpatialPanel } from "../../lib/multipanel";
import { onLoadFailure, runLazy } from "../../lib/runLazy";
import type { Dataset } from "../../lib/types";
import { openFigureDialog } from "../../store/figureDialogs";
import { useApp } from "../../store/useApp";

export interface SpatialWindows extends WindowedSpatial {
  /** The stage's double-click: a panel opens its curve popup. */
  onDoubleClick: (e: MouseEvent<HTMLElement>) => void;
}

export function useSpatialPanelWindows(composition: Composition | null, spatialPanels: SpatialPanel[] | null, datasets: Dataset[], activeId: string | null): SpatialWindows | null {
  const rowRange = useApp((s) => s.rowRange);
  const panelRowRanges = useApp((s) => s.panelRowRanges);
  const windowed = useMemo(
    () => (spatialPanels ? windowSpatialSheets(composition, spatialPanels, datasets, { rowRange, panelRowRanges, activeId }) : null),
    [composition, spatialPanels, datasets, rowRange, panelRowRanges, activeId],
  );
  useEffect(() => {
    if (spatialPanels && panelRowRanges) void runLazy("Updating panel row ranges…", () => import("../../store/panelRowRangeSet")).then((m) => m.dropStalePanelRanges(spatialPanels), onLoadFailure);
  }, [spatialPanels, panelRowRanges]);
  const onDoubleClick = useCallback((e: MouseEvent<HTMLElement>) => {
    const cell = (e.target as HTMLElement).closest(".qzk-spatial-panel");
    if (!cell || !spatialPanels) return;
    const drawn = [...(cell.parentElement?.querySelectorAll(".qzk-spatial-panel") ?? [])].indexOf(cell);
    // The grid draws only the panels whose sheet exists, in order: map its cell back to the page's panel.
    const index = spatialPanels.flatMap((p, i) => (datasets.some((d) => d.id === p.datasetId) ? [i] : []))[drawn];
    // a statistics panel has no curve popup
    if (index !== undefined && !spatialPanels[index].stat) openFigureDialog({ kind: "panelCurve", key: panelRangeKey(spatialPanels[index], index), index });
  }, [spatialPanels, datasets]);
  return useMemo(() => (windowed ? { ...windowed, onDoubleClick } : null), [windowed, onDoubleClick]);
}
