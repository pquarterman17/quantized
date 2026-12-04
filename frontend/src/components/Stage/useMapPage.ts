// An imported Origin heat-map page in the map window (`lib/mapPageView.ts`): the dataset the map reads (cells, not
// interpolated, where Origin draws a heatmap plot), the colour scale it paints with and the payload it hands the canvas.
// Everything is derived from the figure kept by the import, never stored in the window.

import { useMemo } from "react";

import { type CmapSpec, type ColormapName } from "../../lib/colormap";
import type { HalfLim } from "../../lib/axisLim";
import type { MapPayload } from "../../lib/mapdataFetch";
import { mapPageView, type MapPageView } from "../../lib/mapPageView";
import type { Dataset } from "../../lib/types";
import { useApp } from "../../store/useApp";

export interface MapPage {
  /** The dataset to map: `raw`, stamped a native grid when the page draws cells. */
  active: Dataset | null;
  view: MapPageView | null;
  /** The colormap and colour range the canvas paints with: the page's own scale while the user has not picked another. */
  cmap: CmapSpec;
  colorLimits: HalfLim | null;
}

const DEFAULT_CMAP: ColormapName = "viridis";

export function useMapPage(raw: Dataset | null, picked: ColormapName, limits: HalfLim | null, windowId?: string): MapPage {
  const entries = useApp((s) => s.originFigures);
  // the page this window shows (set when a page opened it); absent = the dataset's single page
  const figureId = useApp((s) => (windowId === undefined ? undefined : s.plotWindows.find((w) => w.id === windowId)?.mapFigureId));
  const view = useMemo(() => mapPageView(entries, raw?.id ?? null, figureId), [entries, raw?.id, figureId]);
  const active = useMemo(() => {
    if (!raw || !view?.native || raw.data.metadata?.map_grid === "native") return raw;
    return { ...raw, data: { ...raw.data, metadata: { ...raw.data.metadata, map_grid: "native" } } };
  }, [raw, view]);
  const palette = view?.palette && picked === DEFAULT_CMAP ? view.palette : null;
  return { active, view, cmap: palette?.stops ?? picked, colorLimits: limits ?? palette?.range ?? null };
}

/** `payload` carrying the page's axis ends, tick steps, notes and titles (a payload the page does not touch is returned as is). */
export function usePagePayload(payload: MapPayload | null, view: MapPageView | null): MapPayload | null {
  return useMemo(() => {
    if (!payload || !view) return payload;
    return {
      ...payload,
      // a title the page gave replaces the data's label and its unit
      xLabel: view.xLabel || payload.xLabel,
      xUnit: view.xLabel ? "" : payload.xUnit,
      yLabel: view.yLabel || payload.yLabel,
      yUnit: view.yLabel ? "" : payload.yUnit,
      zLabel: view.zLabel || payload.zLabel,
      zUnit: view.zLabel ? "" : payload.zUnit,
      page: { frame: view.frame, steps: view.steps, notes: view.notes },
    };
  }, [payload, view]);
}
