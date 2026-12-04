// How an imported Origin heat-map PAGE looks in the map window (F-375..F-379).
//
// The window opens on the matrix book's dataset; everything the page decided
// about the picture is read here, live, from the figure the import kept
// (`originFigures`): the axis ends and their direction, the tick steps, the
// axis and colour-bar titles, the decoded colour scale and the page's own
// notes. Nothing of it is copied into the map window's saved state, so it
// survives a `.dwk` save and reopen exactly as far as the figure does, and
// an older release that does not know it simply draws its plainer default
// map. Lazy: reached only from the map window and the Origin apply chunk.
//
// A matrix book plotted by two pages (or twice on one) has no answer of its own. The map window then says WHICH page it
// shows (`PlotWindow.mapFigureId`, the figure entry's id; useMapPage passes it as `figureId`). With no such key the
// dataset's single page is used, and a dataset with several pages keeps the default map.

import { type CmapSpec, COLORMAPS, type RGB } from "./colormap";
import type { OriginFigureEntry } from "./originFigures";

export interface MapPageNote {
  x: number;
  y: number;
  text: string;
}

export interface MapPageView {
  /** Axis ends as the page drew them: left, right, bottom, top (a reversed axis has bottom > top).
   *  Null leaves the axes on the data's own extent (contours, log axes). */
  frame: [number, number, number, number] | null;
  /** Major tick increments (X, Y), null = the app's own round ticks. */
  steps: [number | null, number | null];
  xLabel: string;
  yLabel: string;
  zLabel: string;
  /** The decoded colour scale, or null (the app's default colormap and the data's own range). */
  palette: { range: [number, number]; stops: RGB[] } | null;
  /** The page's own text objects at data positions (the box's top-left corner). */
  notes: MapPageNote[];
  /** Cells, not interpolated: Origin draws a heatmap plot cell by cell. */
  native: boolean;
}

/** The stops of a colormap spec. */
export const stopsOf = (c: CmapSpec): readonly RGB[] => (typeof c === "string" ? COLORMAPS[c] : c);

const hexRgb = (hex: string): RGB | null => {
  const m = /^#([0-9a-f]{2})([0-9a-f]{2})([0-9a-f]{2})$/i.exec(hex);
  return m ? [parseInt(m[1], 16), parseInt(m[2], 16), parseInt(m[3], 16)] : null;
};

const finite = (...v: number[]): boolean => v.every((n) => Number.isFinite(n));

/** The page view of the map window bound to `datasetId`: the page `figureId` names when it maps that dataset, else the one
 *  decoded page that does, else null (a dataset several pages map and the window does not say which). */
export function mapPageView(entries: readonly OriginFigureEntry[], datasetId: string | null, figureId?: string): MapPageView | null {
  if (!datasetId) return null;
  const own = entries.filter((e) => e.datasetId === datasetId && e.figure.map && e.figure.map.z === undefined);
  const pages = own.filter((e) => e.figure.map_colorbar_of === undefined);
  const named = figureId === undefined ? undefined : pages.find((e) => e.id === figureId);
  if (!named && (pages.length !== 1 || own.length !== pages.length + own.filter((e) => e.figure.map_colorbar_of !== undefined).length)) return null;
  const f = (named ?? pages[0]).figure;
  const heat = f.map?.kind === "heatmap";
  const framed = heat && !f.x_log && !f.y_log && finite(f.x_from, f.x_to, f.y_from, f.y_to) && f.x_from !== f.x_to && f.y_from !== f.y_to;
  const step = (s: number | null | undefined): number | null => (typeof s === "number" && Number.isFinite(s) && s !== 0 ? Math.abs(s) : null);
  const stops = heat ? (f.map_scale?.colors ?? []).map(hexRgb) : [];
  const range = f.map_scale?.range;
  const palette = range && stops.length >= 2 && stops.every((s): s is RGB => s !== null) && range[1] > range[0] ? { range, stops } : null;
  return {
    frame: framed ? [f.x_from, f.x_to, f.y_from, f.y_to] : null,
    steps: framed ? [step(f.x_step), step(f.y_step)] : [null, null],
    xLabel: f.x_title_hidden ? "" : (f.x_title ?? ""),
    yLabel: f.y_title_hidden ? "" : (f.y_title ?? ""),
    zLabel: f.map_colorbar_title ?? "",
    palette,
    notes: (f.annotation_marks ?? []).filter((n) => finite(n.x, n.y)),
    native: heat,
  };
}

/** Major ticks at the multiples of `step` inside [lo, hi] (either order), ascending; null when `step` is unusable or would
 *  give none or more than 60 (the caller then uses its round ticks). The page's own rule: its ticks land on multiples of
 *  the increment, not on `from + k * step` (a 0.5..10.5 axis with step 1 is labelled 1..10). */
export function pageTicks(lo: number, hi: number, step: number | null): number[] | null {
  if (step === null || !(step > 0) || !finite(lo, hi)) return null;
  const a = Math.min(lo, hi);
  const b = Math.max(lo, hi);
  const first = Math.ceil(a / step - 1e-9);
  const last = Math.floor(b / step + 1e-9);
  if (last < first || last - first > 60) return null;
  return Array.from({ length: last - first + 1 }, (_, i) => Number(((first + i) * step).toPrecision(12)));
}
