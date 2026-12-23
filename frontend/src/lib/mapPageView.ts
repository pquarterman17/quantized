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
// shows (`PlotWindow.pageId`, the figure entry's id; useMapPage passes it as `figureId`). With no such key the
// dataset's single page is used, and a dataset with several pages keeps the default map.

import { type CmapSpec, COLORMAPS, type RGB } from "./colormap";
import type { OriginFigureEntry } from "./originFigures";
import type { OriginMapScale } from "./originMapSpec";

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

/** The page's colour scale as the canvas's stops: in bands where the file gives its levels, else a ramp through its colours. */
function pagePalette(scale: OriginMapScale | undefined): MapPageView["palette"] {
  const colors = (scale?.colors ?? []).map(hexRgb);
  const range = scale?.range;
  if (!scale || !range || !(range[1] > range[0]) || !colors.every((s): s is RGB => s !== null)) return null;
  if (!scale.levels) return colors.length >= 2 ? { range, stops: colors } : null;
  const edges = bandEdges(scale.levels, colors.length);
  return edges ? { range, stops: stepStops({ edges, levels: scale.levels, colors }) } : null;
}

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
  const palette = heat ? pagePalette(f.map_scale) : null;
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

// -- a banded colour scale ------------------------------------------------------------------------------------------------
// Colour k over [level k, level k+1). The canvas's ramp is a list of evenly spaced stops, so the bands go in as a long list of
// stops carrying the bands themselves: cells, labels and note ink read the stops unchanged, the colour bar and the export read
// the bands. Kept here, not in a module of its own: a new lazy chunk adds bytes to the eager bundle's preload list.

export interface StepBands {
  /** N + 1 rising positions on the ramp, 0 first and 1 last. */
  edges: number[];
  /** The N + 1 stored levels: a cell's band is found by comparing its value with these, never through `edges` (a level
   *  of 3e-16 in a -4 to 4 scale is the same ramp position as 0, and Origin paints the two bands differently). */
  levels: number[];
  colors: RGB[];
}

/** `flip` is the same bands with the colours in reverse order; `colourAt` is the band of value `v` while the colour
 *  limits [lo, hi] are the scale's own, else null (the reader then samples the stops over its limits). Methods, so a
 *  reader needs only this module's types (no import of its code, which would add its chunk to every lazy caller's
 *  preload list, in the eager bundle). */
export type StepStops = RGB[] & { bands?: StepBands; flip?: () => StepStops; colourAt?: (v: number, lo: number, hi: number) => RGB | null };

const MIN_SAMPLES = 4096;
const MAX_SAMPLES = 65536;
const SAMPLES_PER_BAND = 8;

/** The levels of a scale as ramp positions, or null when they are not `n + 1` rising finite numbers. */
export function bandEdges(levels: readonly number[], n: number): number[] | null {
  if (n < 1 || levels.length !== n + 1 || !levels.every(Number.isFinite)) return null;
  if (levels.some((v, i) => i > 0 && !(v > levels[i - 1]))) return null;
  const [lo, hi] = [levels[0], levels[n]];
  return levels.map((v, i) => (i === n ? 1 : (v - lo) / (hi - lo)));
}

export function stepStops(bands: StepBands): StepStops {
  const { edges, colors } = bands;
  const n = colors.length;
  const even = edges.every((e, i) => Math.abs(e - i / n) < 1e-9);
  // even bands: a whole number of samples per band, so every edge is a sample (and belongs to the band above it)
  const narrowest = Math.min(...colors.map((_, i) => edges[i + 1] - edges[i]));
  const per = Math.max(SAMPLES_PER_BAND, Math.ceil(MIN_SAMPLES / n));
  const last = even ? per * n : Math.min(MAX_SAMPLES, Math.max(MIN_SAMPLES, Math.ceil(SAMPLES_PER_BAND / narrowest)));
  const stops: StepStops = new Array<RGB>(last + 1);
  let k = 0;
  for (let j = 0; j <= last; j++) {
    if (even) k = Math.min(n - 1, Math.floor(j / per));
    else while (k < n - 1 && j / last >= edges[k + 1] - 1e-12) k++;
    stops[j] = colors[k];
  }
  stops.bands = bands;
  stops.flip = () => stepStops(reverseBands(bands));
  const { levels } = bands;
  stops.colourAt = (v, lo, hi) => {
    if (lo !== levels[0] || hi !== levels[n] || !(v >= lo && v <= hi)) return null;
    let [a, b] = [0, n - 1]; // the last band whose level is at or below v
    while (a < b) {
      const m = (a + b + 1) >> 1;
      if (levels[m] <= v) a = m;
      else b = m - 1;
    }
    return colors[a];
  };
  return stops;
}

/** The same levels with the colours in reverse order (mirroring the levels instead would round them). */
export const reverseBands = (bands: StepBands): StepBands => ({ ...bands, colors: [...bands.colors].reverse() });

/** The bands on a colour bar: `pos(f0, f1)` is the rectangle of the part of the bar between two ramp positions. */
export function paintStepBar(ctx: CanvasRenderingContext2D, { edges, levels, colors }: StepBands, pos: (f0: number, f1: number) => [number, number, number, number], lo: number | null, hi: number | null, log: boolean): void {
  // a log colour scale over the scale's own limits: cells go by their level, so each level sits at its log tick
  const byLog = log && lo === levels[0] && hi === levels[colors.length] && lo > 0;
  const at = byLog ? levels.map((v) => Math.log(v / levels[0]) / Math.log(levels[colors.length] / levels[0])) : edges;
  colors.forEach((rgb, k) => {
    ctx.fillStyle = `rgb(${rgb[0]}, ${rgb[1]}, ${rgb[2]})`;
    ctx.fillRect(...pos(at[k], 1)); // to the bar's end, painted over by the next band: no seams between narrow bands
  });
}
