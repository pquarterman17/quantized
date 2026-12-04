// An imported Origin heat-map page in the map window (`lib/mapPageView.ts`): the dataset the map reads (cells, not
// interpolated, where Origin draws a heatmap plot), the colour scale it paints with and the payload it hands the canvas.
// Everything is derived from the figure kept by the import, never stored in the window.

import { useMemo } from "react";

import { type CmapSpec, type ColormapName, type RGB } from "../../lib/colormap";
import type { HalfLim } from "../../lib/axisLim";
import type { MapPayload } from "../../lib/mapdataFetch";
import { cleanMapLook, type MapLook, type PaintLook, paintLook, resolveBar, resolveCmap } from "../../lib/mapLook";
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
  /** The imported page's own colour list, whether or not it is the one drawn (null = none). */
  pageStops: readonly RGB[] | null;
  /** The map's saved look, validated (`cleanMapLook`): what the popup edits and the export sends. */
  look: MapLook | undefined;
  /** Under / over / missing colours and the centre, for the heatmap painter. */
  paint: PaintLook | null;
}

const DEFAULT_CMAP: ColormapName = "viridis";

export function useMapPage(raw: Dataset | null, picked: ColormapName, limits: HalfLim | null, windowId?: string, savedLook?: unknown): MapPage {
  const entries = useApp((s) => s.originFigures);
  // the page this window shows (set when a page opened it); absent = the dataset's single page
  const figureId = useApp((s) => (windowId === undefined ? undefined : s.plotWindows.find((w) => w.id === windowId)?.pageId));
  const view = useMemo(() => mapPageView(entries, raw?.id ?? null, figureId), [entries, raw?.id, figureId]);
  const active = useMemo(() => {
    if (!raw || !view?.native || raw.data.metadata?.map_grid === "native") return raw;
    return { ...raw, data: { ...raw.data, metadata: { ...raw.data.metadata, map_grid: "native" } } };
  }, [raw, view]);
  const palette = view?.palette && picked === DEFAULT_CMAP ? view.palette : null;
  const look = useMemo(() => cleanMapLook(savedLook), [savedLook]);
  const pageStops = palette?.stops ?? null;
  const cmap = useMemo(() => (look?.palette ? resolveCmap(picked, pageStops, look.palette) : (pageStops ?? picked)), [look, picked, pageStops]);
  const paint = useMemo(() => paintLook(look?.palette), [look]);
  return { active, view, pageStops: view?.palette?.stops ?? null, cmap, colorLimits: limits ?? palette?.range ?? null, look, paint };
}

/** `payload` carrying the page's axis ends, tick steps, notes and titles (a payload the page does not touch is returned as is). */
export function usePagePayload(payload: MapPayload | null, view: MapPageView | null, look?: MapLook): MapPayload | null {
  const bar = useMemo(() => resolveBar(look?.bar), [look]);
  return useMemo(() => {
    if (!payload || (!view && !bar)) return payload;
    const withBar = bar ? { ...payload, bar } : payload;
    if (!view) return withBar;
    return {
      ...withBar,
      // a title the page gave replaces the data's label and its unit
      xLabel: view.xLabel || payload.xLabel,
      xUnit: view.xLabel ? "" : payload.xUnit,
      yLabel: view.yLabel || payload.yLabel,
      yUnit: view.yLabel ? "" : payload.yUnit,
      zLabel: view.zLabel || payload.zLabel,
      zUnit: view.zLabel ? "" : payload.zUnit,
      page: { frame: view.frame, steps: view.steps, notes: view.notes },
    };
  }, [payload, view, bar]);
}
