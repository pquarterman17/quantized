// A spatial page's per-panel row windows on screen (ROW_RANGE_CONTRACT 3.6): the panels re-pointed at their cut sheets
// (`lib/panelRowRanges.windowSpatialSheets`, the one function "Export page" calls too), the hygiene that drops a window whose
// panel is gone, and the double-click that opens a panel's popup. A page with no window of its own renders exactly as before.

import { useCallback, useEffect, useMemo } from "react";
import type { MouseEvent } from "react";

import type { Composition } from "../../lib/composition";
import { panelRangeKey, windowSpatialSheets, type WindowedSpatial } from "../../lib/panelRowRanges";
import { spatialPlottedChannels, type SpatialPanel } from "../../lib/multipanel";
import { onLoadFailure, runLazy } from "../../lib/runLazy";
import type { Dataset } from "../../lib/types";
import type uPlot from "uplot";

import { openFigureDialog } from "../../store/figureDialogs";
import type { PanelHit } from "./spatialPanelHit";
import { useApp } from "../../store/useApp";
import { editPanelLegendRow, editPanelTitle, panelTitleBox } from "../../store/inPlacePanel";

export interface SpatialWindows extends WindowedSpatial {
  /** The stage's double-click: a panel opens its curve popup. */
  onDoubleClick: (e: MouseEvent<HTMLElement>) => void;
}

export function useSpatialPanelWindows(composition: Composition | null, spatialPanels: SpatialPanel[] | null, datasets: Dataset[], activeId: string | null): SpatialWindows | null {
  const rowRange = useApp((s) => s.rowRange);
  const panelRowRanges = useApp((s) => s.panelRowRanges);
  const panelViews = useApp((s) => s.panelViews);
  const windowed = useMemo(
    () => (spatialPanels ? windowSpatialSheets(composition, spatialPanels, datasets, { rowRange, panelRowRanges, panelViews, activeId }) : null),
    [composition, spatialPanels, datasets, rowRange, panelRowRanges, panelViews, activeId],
  );
  useEffect(() => {
    if (spatialPanels && panelRowRanges) void runLazy("Updating panel row ranges…", () => import("../../store/panelRowRangeSet")).then((m) => m.dropStalePanelRanges(spatialPanels), onLoadFailure);
  }, [spatialPanels, panelRowRanges]);
  // a view whose panel is gone for good (its figure or sheet left the project, or it is bound to another sheet) is dropped
  useEffect(() => {
    if (spatialPanels && panelViews) void runLazy("Updating panel settings…", () => import("../../store/panelViewSet")).then((m) => m.dropStalePanelViews(spatialPanels), onLoadFailure);
  }, [spatialPanels, panelViews, datasets]);
  const onDoubleClick = useCallback((e: MouseEvent<HTMLElement>) => {
    const cell = (e.target as HTMLElement).closest(".qzk-spatial-panel");
    if (!cell || !spatialPanels) return;
    const drawn = [...(cell.parentElement?.querySelectorAll(".qzk-spatial-panel") ?? [])].indexOf(cell);
    // The grid draws only the panels whose sheet exists, in order: map its cell back to the page's panel.
    const index = spatialPanels.flatMap((p, i) => (datasets.some((d) => d.id === p.datasetId) ? [i] : []))[drawn];
    // a statistics panel has no curve popup
    if (index === undefined || spatialPanels[index].stat) return;
    const key = panelRangeKey(spatialPanels[index], index);
    // the panel's legend, an axis band or a curve open that panel's own popup; anything else its row window (as before)
    // (the legend sits under the plot's own overlay, so it is found by where the pointer is, not by what it hit)
    const onLegend = [...cell.querySelectorAll(".qzk-spatial-legend")].some((l) => {
      const r = l.getBoundingClientRect();
      return e.clientX >= r.left && e.clientX <= r.right && e.clientY >= r.top && e.clientY <= r.bottom;
    });
    const { clientX, clientY } = e;
    const row = e.altKey || !onLegend ? null : [...cell.querySelectorAll<HTMLElement>(".qzk-spatial-legend .it[data-display]")].find((r) => { const b = r.getBoundingClientRect(); return clientX >= b.left && clientX <= b.right && clientY >= b.top && clientY <= b.bottom; });
    const channel = row ? spatialPlottedChannels(spatialPanels[index])[Number(row.dataset.display)] : undefined;
    const labelEl = row?.querySelector(".qzk-legend-label");
    if (row && labelEl && channel !== undefined) return editPanelLegendRow(key, channel, labelEl.textContent ?? "", labelEl); // one row's label types in place
    if (onLegend) return openFigureDialog({ kind: "legend", scope: { panel: key } });
    const uEl = cell.querySelector(".uplot") as (Element & { qzPlot?: uPlot }) | null;
    const over = cell.querySelector(".u-over")?.getBoundingClientRect();
    const root = uEl?.getBoundingClientRect();
    const panel = spatialPanels[index];
    const u = uEl?.qzPlot;
    const open = (hit: PanelHit) => {
      // an axis title (the outer strip of the axis band) types in place; the rest of the band, and Alt, open the popup
      if (hit && "axis" in hit && !e.altKey && over && root && (hit.axis === "x" || hit.axis === "y")) {
        const ax = u?.axes[hit.axis === "x" ? 0 : 1];
        const text = (typeof ax?.label === "string" && ax.label) || (hit.axis === "x" ? useApp.getState().panelViews?.[key]?.xAxisLabel : useApp.getState().panelViews?.[key]?.yAxisLabel) || "";
        const size = ax?.labelSize ?? 30;
        const t = text ? panelTitleBox(hit.axis, root, over, clientX, clientY, size, text) : null;
        if (t) {
          const v = hit.axis === "y";
          const cover = v ? { left: root.left, top: over.top, width: size, height: over.bottom - over.top } : { left: over.left, top: root.bottom - size, width: over.right - over.left, height: size };
          return editPanelTitle(key, hit.axis, text, t, v, cover);
        }
      }
      openFigureDialog(!hit ? { kind: "panels", tab: "Row range", key } : "axis" in hit ? { kind: "axis", axis: hit.axis, scope: { panel: key } } : { kind: "plotDetails", channel: hit.channel, scope: { panel: key } });
    };
    if (!over || !root) return open(null);
    void runLazy("Opening the panel…", () => import("./spatialPanelHit")).then((m) => m.spatialPanelHit(uEl?.qzPlot, panel, over, root, clientX, clientY)).then(open, onLoadFailure);
  }, [spatialPanels, datasets]);
  return useMemo(() => (windowed ? { ...windowed, onDoubleClick } : null), [windowed, onDoubleClick]);
}
