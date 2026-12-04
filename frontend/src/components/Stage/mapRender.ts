// Canvas2D rendering for the 2-D map viewer (pure of React). Kept beside
// MapStage so the view component stays a thin shell over this logic. The grid
// is painted to an offscreen nx×ny canvas then blitted scaled — one GPU
// up-scale instead of nx·ny rects. NaN cells (outside the data hull) are
// transparent (gaps), matching uPlot's null = gap for 1-D.

import { type CmapSpec, normalize, sampleColormap } from "../../lib/colormap";
import { stopsOf } from "../../lib/mapPageView";
import { computeContours, contourLevels, type LevelScale, ringToCanvas } from "../../lib/contour";
import { fitAspectRect, shouldLockAspect } from "../../lib/mapAspect";
import type { MapPayload } from "../../lib/mapdataFetch";
import type { RsmPeak } from "../../lib/types";
import { drawColorbar, fmt } from "./mapColorbar";
import { BAR_LEFT, mapMargins, monoFont, type MapMargins } from "./mapTextLayout";
import { textSizes } from "../../lib/niceTicks";
import type { CellLabelPaint } from "../../lib/cellLabelsNative";
import { drawCellLabels } from "./mapCellLabels";
import type { MapScaleBar } from "../../lib/mapScaleBarOptions";
import { drawMapScaleBar } from "./mapScaleBarDraw";
import { withUnit } from "../../lib/unitDisplay";
import { contrastTextColor } from "../../lib/cellLabels";
import { axisTicks, contourClip, drawPageNotes, imageBox, mapExtent, nearestIndex } from "./mapPageDraw";

// Homed here, NOT in lib/mapView.ts: this is a RENDERER decision, and
// lib/mapView.ts is eagerly reachable (lib/workspaceSerialize.ts) while this
// module is only pulled in with the map itself. Keeping it beside `draw`, its
// one consumer, keeps the eager chunk free of it.
/** The [lo, hi] the heatmap should actually paint with: the user's explicit
 *  limits when they are usable, the payload's own extent otherwise.
 *
 *  In log mode `autoLo` is the grid's smallest POSITIVE cell (what
 *  `mapRender.draw` passes): an explicit non-positive `lo` is raised to that
 *  floor. The raise can push `lo` past the explicit `hi` (enter `-1 … 2` on
 *  data that starts at 7), and the first cut returned null there — a blank
 *  heatmap AND a blank colourbar with nothing to explain either. Any unusable
 *  explicit pair now falls back to the AUTO extent instead, so switching to
 *  log, or typing a range the data cannot honour, never blanks a map that has
 *  something to paint.
 *
 *  Null is reserved for the genuinely empty case: no usable auto extent —
 *  which in log mode means the grid has no positive cell at all, and there is
 *  nothing a log scale could show. */
export function effectiveColorLimits(
  colorLimits: readonly [number | null, number | null] | null, // a null side = auto (lib/axisLim.ts)
  autoLo: number | null,
  autoHi: number | null,
  logZ = false,
): [number, number] | null {
  const auto: [number, number] | null =
    autoLo !== null && autoHi !== null && autoHi > autoLo ? [autoLo, autoHi] : null;
  if (!colorLimits) {
    // Round 4, finding 5: the same non-positive-log-floor rule the explicit
    // branch below applies to `colorLimits` also applies to `auto` here —
    // unreachable from `draw` (which only passes `minPositive`'s
    // null-or-positive result), but this function answers for itself.
    if (logZ && auto && auto[0] <= 0) return null;
    return auto;
  }
  // P2.8 residual (b): a null side is auto for THAT side, filled from `auto` (log mode: the log floor).
  const [typedLo, typedHi] = colorLimits;
  if ((typedLo === null || typedHi === null) && !auto) return null;
  let lo = typedLo ?? auto?.[0] ?? 0; // `?? 0` is unreachable: `auto` is set here
  const hi = typedHi ?? auto?.[1] ?? 0;
  if (logZ && lo <= 0) {
    // No positive floor to raise to: null, not the auto pair. `draw` passes
    // `minPositive(p.zGrid)` here, which is null or strictly positive, so this
    // is unreachable from the canvas — but this function is exported and
    // tested standalone, and returning a NON-POSITIVE auto pair as a log range
    // contradicted the header's own "null is reserved for … no positive cell
    // at all" (P2.8 review round 3, finding 5).
    if (autoLo === null || autoLo <= 0) return null;
    lo = autoLo;
  }
  if (!(hi > lo)) return auto;
  return [lo, hi];
}


/** Interactive contour overlay controls (Inspector "2-D map" card; store
 *  fields `contourOn`/`contourLevelCount`/`contourScale`). Mirrors
 *  `calc/figure_map.py::_contour_levels`'s `levels`/`level_scale` — see
 *  `lib/contour.ts`. */
export interface ContourOptions {
  on: boolean;
  levelCount: number;
  scale: LevelScale;
}

export interface Readout {
  x: number;
  y: number;
  z: number | null;
}

// `fmt` lives in the colour-bar leaf (its first user there); re-exported for the overlays.
export { fmt } from "./mapColorbar";

function cssVar(name: string, fallback: string): string {
  if (typeof getComputedStyle !== "function") return fallback;
  const v = getComputedStyle(document.documentElement).getPropertyValue(name).trim();
  return v || fallback;
}

/** Plot-area rectangle (inside the axis/colorbar margins), in CSS px.
 *  Exported so `lib/roi.ts`-consuming callers (RSM_CUTS_PLAN item 4) can
 *  build their own data<->px projector off the SAME margins `hitTest`/
 *  `dataToPx` use, without duplicating the margins (`mapMargins`, which grow with the text size).
 *
 *  Stretches to fill the available area by default; LOCKS to the data's own
 *  aspect ratio (letterboxed, centred) when both displayed axes share a unit
 *  for which that's physically meaningful (RSM_CUTS_PLAN item 17 -- see
 *  `lib/mapAspect.ts` for why Qx/Qz locks but 2Theta/Omega, both nominally
 *  "deg", does not). `hitTest`/`dataToPx`/`draw` all call this SAME function
 *  so the pointer readout, ROI placement, and every draw pass agree on
 *  exactly one rectangle. */
export function plotRect(p: MapPayload, w: number, h: number) {
  const m = mapMargins(w);
  const avail = { x: m.left, y: m.top, w: Math.max(1, w - m.left - m.right), h: Math.max(1, h - m.top - m.bottom) };
  if (!shouldLockAspect(p.xUnit, p.yUnit)) return avail;
  const e = mapExtent(p);
  const xSpan = Math.abs(e.xmax - e.xmin);
  const ySpan = Math.abs(e.ymax - e.ymin);
  return fitAspectRect(avail, xSpan, ySpan);
}

/** Map a pointer position to (x, y, z) at the nearest grid cell, or null if the
 *  pointer is outside the plot area. Pure (no canvas) so it is unit-testable. */
export function hitTest(p: MapPayload, w: number, h: number, px: number, py: number): Readout | null {
  const rect = plotRect(p, w, h);
  if (px < rect.x || px > rect.x + rect.w || py < rect.y || py > rect.y + rect.h) return null;
  const { xAxis, yAxis, zGrid } = p;
  const { xmin, xmax, ymin, ymax } = mapExtent(p);
  const fx = (px - rect.x) / rect.w;
  const fy = (py - rect.y) / rect.h;
  const x = xmin + fx * (xmax - xmin);
  const y = ymax - fy * (ymax - ymin); // screen y is top-down; data y is bottom-up
  const i = nearestIndex(xAxis, x);
  const j = nearestIndex(yAxis, y);
  return { x, y, z: zGrid[j]?.[i] ?? null };
}

/** The exact inverse of `hitTest`'s linear mapping, INCLUDING the y-flip —
 *  kept directly beside `hitTest` and built off the SAME `plotRect` (RSM_CUTS_PLAN
 *  item 4) so the forward and inverse mappings can never drift apart. Used
 *  by `lib/roi.ts::rectToPx` (and, later, the ROI overlay's draw pass) to
 *  place ROI geometry stored in DATA coords back onto the canvas. Null when
 *  (x, y) falls outside the map's own axis range — nothing sane to draw
 *  off the edge of the data. */
export function dataToPx(p: MapPayload, w: number, h: number, x: number, y: number): [number, number] | null {
  const rect = plotRect(p, w, h);
  const { xmin, xmax, ymin, ymax } = mapExtent(p);
  if (xmin == null || xmax == null || ymin == null || ymax == null) return null;
  if (x < Math.min(xmin, xmax) || x > Math.max(xmin, xmax)) return null;
  if (y < Math.min(ymin, ymax) || y > Math.max(ymin, ymax)) return null;
  const fx = xmax === xmin ? 0 : (x - xmin) / (xmax - xmin);
  const fy = ymax === ymin ? 0 : (ymax - y) / (ymax - ymin); // inverse of hitTest's screen-y flip
  return [rect.x + fx * rect.w, rect.y + fy * rect.h];
}

/** Map an RSM peak to (x, y) in the map's *current* space (angular vs Q),
 *  chosen by the displayed axis labels. Returns null when the peak lacks finite
 *  coordinates in that space. centre_angle is `[omega, 2theta]`. */
export function peakMarkerXY(
  peak: RsmPeak,
  xLabel: string,
  yLabel: string,
): [number, number] | null {
  const pick = (label: string): number | null => {
    if (label === "2Theta") return peak.centre_angle[1];
    if (label === "Omega") return peak.centre_angle[0];
    if (label === "Qx") return peak.centre_Q[0];
    if (label === "Qz") return peak.centre_Q[1];
    return null;
  };
  const x = pick(xLabel);
  const y = pick(yLabel);
  if (x == null || y == null || !Number.isFinite(x) || !Number.isFinite(y)) return null;
  return [x, y];
}

/** Smallest strictly-positive finite cell (the log-scale colour floor). */
export function minPositive(grid: (number | null)[][]): number | null {
  let lo = Infinity;
  for (const row of grid) {
    for (const v of row) {
      if (v != null && Number.isFinite(v) && v > 0 && v < lo) lo = v;
    }
  }
  return Number.isFinite(lo) ? lo : null;
}

/** Build the offscreen `nx×ny` heatmap RGBA buffer for the map grid: one texel
 *  per cell, coloured by `cmap` over `[lo, hi]` (log-optional). Rows are flipped
 *  vertically so texel row 0 is the top (max y). A null / out-of-range cell is
 *  transparent (alpha 0) — the 2-D "gap", matching uPlot's null-gap for 1-D.
 *  Pure (no canvas/DOM), so the colour mapping + NaN transparency + flip are
 *  unit-testable against raw RGBA. */
export function buildHeatmapImage(
  p: MapPayload,
  lo: number,
  hi: number,
  logZ: boolean,
  cmap: CmapSpec,
): { data: Uint8ClampedArray; width: number; height: number } {
  const nx = p.xAxis.length;
  const ny = p.yAxis.length;
  const stops = stopsOf(cmap);
  const data = new Uint8ClampedArray(nx * ny * 4);
  for (let j = 0; j < ny; j++) {
    for (let i = 0; i < nx; i++) {
      const v = p.zGrid[j]?.[i];
      const px = ((ny - 1 - j) * nx + i) * 4; // flip: texel row 0 = max y
      const t = v == null ? null : normalize(v, lo, hi, logZ);
      if (t == null) {
        data[px + 3] = 0; // transparent gap
        continue;
      }
      const [r, g, b] = sampleColormap(stops, t);
      data[px] = r;
      data[px + 1] = g;
      data[px + 2] = b;
      data[px + 3] = 255;
    }
  }
  return { data, width: nx, height: ny };
}

export function draw(
  canvas: HTMLCanvasElement,
  host: HTMLElement,
  p: MapPayload | null,
  cmap: CmapSpec,
  logZ: boolean,
  peaks: RsmPeak[] | null = null,
  smooth = true,
  contour: ContourOptions | null = null,
  // Audit P2.8: the user's explicit colour limits, or null for "auto" (the
  // payload's own z extent — exactly what this function used before). Last and
  // defaulted so every existing caller and test is untouched.
  colorLimits: readonly [number | null, number | null] | null = null,
  // The cell-value labels option (MapViewState.cellLabels); null/absent = none.
  cellLabels: CellLabelPaint | null = null,
  // The scale bar option (MapViewState.scaleBar); null/absent = none.
  scaleBar: MapScaleBar | null = null,
  // Returns the [lo, hi] actually PAINTED (null when there is nothing to
  // paint) — P2.8 review round 3, finding 2. The Inspector's colour-limit
  // fields would otherwise go on showing a pair the renderer silently
  // replaced; `components/Stage/useMapPaint.ts` reports this back into the
  // store so that row can say what the map is really doing.
): [number, number] | null {
  const ctx = canvas.getContext("2d");
  if (!ctx) return null; // jsdom / headless — nothing to paint
  const W = host.clientWidth || 600;
  const H = host.clientHeight || 400;
  const dpr = typeof window !== "undefined" ? window.devicePixelRatio || 1 : 1;
  canvas.width = Math.round(W * dpr);
  canvas.height = Math.round(H * dpr);
  ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
  ctx.clearRect(0, 0, W, H);
  if (!p) return null;

  const ink = cssVar("--text", "#e6e6e6");
  const muted = cssVar("--text-dim", "#9aa");
  const rect = plotRect(p, W, H);
  // Log mode floors at the smallest positive cell (0/negative -> transparent).
  // P2.8: explicit colour limits win over that auto extent; `effectiveColorLimits`
  // keeps the log floor as the lower bound when the explicit `lo` is non-positive
  // and falls back to the auto extent when the pair is unusable, so switching a
  // clipped map to log never blanks it. Both the heatmap and the colourbar below
  // read the SAME pair, so the scale bar cannot disagree with the pixels it
  // labels.
  //
  // RESIDUAL, recorded rather than papered over (P2.8 review round 2, finding
  // 17): the isolines are NOT clipped to `limits`. That happens in
  // `drawContours`, which `draw` calls below — see its header, where the
  // decision is written out (P2.8 review round 3, finding 6: this note used to
  // say "further down this function", which is not where the code is).
  const limits = effectiveColorLimits(colorLimits, logZ ? minPositive(p.zGrid) : p.zMin, p.zMax, logZ);
  const lo = limits ? limits[0] : null;
  const hi = limits ? limits[1] : null;

  // Offscreen nx×ny image (built pure), then one scaled blit.
  if (lo != null && hi != null && hi > lo) {
    const { data, width: nx, height: ny } = buildHeatmapImage(p, lo, hi, logZ, cmap);
    const off = document.createElement("canvas");
    off.width = nx;
    off.height = ny;
    const octx = off.getContext("2d");
    if (octx) {
      const img = octx.createImageData(nx, ny);
      img.data.set(data);
      octx.putImageData(img, 0, 0);
      // smooth = bilinear-interpolated heatmap; off = crisp pixel cells
      // (Preferences ▸ Plot ▸ Antialias). Crisp suits sparse RSM grids.
      ctx.imageSmoothingEnabled = smooth;
      // Each texel CENTRED on its axis value (`zGrid[j][i]` sits at
      // `(xAxis[i], yAxis[j])`, as the ticks, readout, contours and export
      // place it): the image overhangs the frame by half a cell, clipped.
      const box = imageBox(p, rect); // a page's frame can mirror either direction
      ctx.save();
      ctx.beginPath();
      ctx.rect(rect.x, rect.y, rect.w, rect.h);
      ctx.clip();
      ctx.translate(box.flipX ? 2 * box.x + box.w : 0, box.flipY ? 2 * box.y + box.h : 0);
      ctx.scale(box.flipX ? -1 : 1, box.flipY ? -1 : 1);
      ctx.drawImage(off, box.x, box.y, box.w, box.h);
      ctx.restore();
    }
  }

  // Plot border.
  ctx.strokeStyle = muted;
  ctx.lineWidth = 1;
  ctx.strokeRect(rect.x + 0.5, rect.y + 0.5, rect.w, rect.h);

  if (cellLabels && lo != null && hi != null && hi > lo) drawCellLabels(ctx, p, rect, cellLabels, lo, hi, logZ, cmap);
  if (contour?.on) drawContours(ctx, p, rect, contour, ink);
  drawAxes(ctx, p, rect, ink, muted, mapMargins(W));
  drawPageNotes(ctx, p, rect, (x, y) => {
    const v = p.zGrid[nearestIndex(p.yAxis, y)]?.[nearestIndex(p.xAxis, x)];
    const t = v == null || lo == null || hi == null ? null : normalize(v, lo, hi, logZ);
    if (t == null) return ink;
    const [r, g, b] = sampleColormap(stopsOf(cmap), t);
    return contrastTextColor(r, g, b);
  });
  drawColorbar(ctx, p, rect, W - mapMargins(W).right + BAR_LEFT, cmap, lo, hi, logZ, ink, muted, mapMargins(W));
  if (peaks && peaks.length) drawPeaks(ctx, p, rect, peaks, ink);
  if (scaleBar) drawMapScaleBar(ctx, p, rect, scaleBar);
  return limits;
}

/** Stroke the isolines from `lib/contour.ts` over the heatmap. Every level
 *  uses a single ink-coloured line (not a per-level colormap sample):
 *  sampling the active colormap at a level's own value would put the line in
 *  a hue close to the surrounding cells at that value -- exactly where
 *  contrast is needed most (viridis's dark end over a dark heatmap region,
 *  for instance). A fixed contrasting stroke (the theme's `--text` colour,
 *  the same convention matplotlib's default contour uses over any colormap)
 *  reads reliably regardless of the colormap or theme. Clipped to the plot
 *  rect -- `lib/contour.ts` documents that a ring can overshoot the grid
 *  edge by half a cell (d3-contour's cell-centred sampling convention).
 *
 *  RESIDUAL, DELIBERATE (P2.8 review round 2, finding 17): the levels come
 *  from `p.zMin`/`p.zMax` — the DATA's own extent — not from the explicit
 *  colour limits `draw` paints the heatmap and colourbar with. With clipped
 *  limits the isolines and the colourbar therefore describe different ranges.
 *  A contour level is a feature OF THE DATA, and clipping the colour mapping
 *  is not a statement about where the isolines are; this is a decision, not an
 *  oversight. */
function drawContours(
  ctx: CanvasRenderingContext2D,
  p: MapPayload,
  rect: { x: number; y: number; w: number; h: number },
  contour: ContourOptions,
  ink: string,
) {
  if (p.zMin == null || p.zMax == null) return;
  let levels: number[];
  try {
    levels = contourLevels(p.zMin, p.zMax, contour.levelCount, contour.scale);
  } catch {
    return; // degenerate z-range (all-null map, zero span, …) — no lines to draw
  }
  const lines = computeContours(p.xAxis, p.yAxis, p.zGrid, levels);
  ctx.save();
  ctx.beginPath();
  const keep = contourClip(p, rect); // a page's frame is wider than the data: no isoline lives in that margin
  ctx.rect(keep.x, keep.y, keep.w, keep.h);
  ctx.clip();
  ctx.strokeStyle = ink;
  ctx.globalAlpha = 0.8;
  ctx.lineWidth = 1;
  ctx.lineJoin = "round";
  for (const line of lines) {
    for (const ring of line.rings) {
      if (ring.length < 2) continue;
      const px = ringToCanvas(ring, p.xAxis, p.yAxis, rect, mapExtent(p));
      ctx.beginPath();
      ctx.moveTo(px[0][0], px[0][1]);
      for (let k = 1; k < px.length; k++) ctx.lineTo(px[k][0], px[k][1]);
      ctx.stroke();
    }
  }
  ctx.restore();
}

function drawPeaks(
  ctx: CanvasRenderingContext2D,
  p: MapPayload,
  rect: { x: number; y: number; w: number; h: number },
  peaks: RsmPeak[],
  ink: string,
) {
  const { xmin, xmax, ymin, ymax } = mapExtent(p);
  ctx.font = monoFont(textSizes(rect.x + rect.w + 1).note);
  for (const peak of peaks) {
    const xy = peakMarkerXY(peak, p.xLabel, p.yLabel);
    if (!xy) continue;
    const [vx, vy] = xy;
    if (vx < Math.min(xmin, xmax) || vx > Math.max(xmin, xmax) || vy < Math.min(ymin, ymax) || vy > Math.max(ymin, ymax)) continue; // off-map
    const sx = rect.x + ((vx - xmin) / (xmax - xmin)) * rect.w;
    const sy = rect.y + rect.h - ((vy - ymin) / (ymax - ymin)) * rect.h;
    // White cross with a dark halo so it reads on any colormap value.
    ctx.lineWidth = 3;
    ctx.strokeStyle = "rgba(0,0,0,0.6)";
    _cross(ctx, sx, sy, 6);
    ctx.lineWidth = 1.5;
    ctx.strokeStyle = "#fff";
    _cross(ctx, sx, sy, 6);
    ctx.fillStyle = ink;
    ctx.textAlign = "left";
    ctx.textBaseline = "bottom";
    ctx.fillText(peak.classification, sx + 8, sy - 2);
  }
}

function _cross(ctx: CanvasRenderingContext2D, x: number, y: number, r: number) {
  ctx.beginPath();
  ctx.moveTo(x - r, y);
  ctx.lineTo(x + r, y);
  ctx.moveTo(x, y - r);
  ctx.lineTo(x, y + r);
  ctx.stroke();
}

function drawAxes(
  ctx: CanvasRenderingContext2D,
  p: MapPayload,
  rect: { x: number; y: number; w: number; h: number },
  ink: string,
  muted: string,
  m: MapMargins,
) {
  const t = m.t;
  const { xmin, xmax, ymin, ymax } = mapExtent(p);
  ctx.fillStyle = muted;
  ctx.strokeStyle = muted;
  ctx.font = monoFont(t.tick);
  // Nice round ticks (60, 60.5, 61 …) positioned at their value's fraction.
  ctx.textAlign = "center";
  ctx.textBaseline = "top";
  let lastRight = -Infinity; // a label that would touch the one before it is left out, as on an X-Y plot (the tick stays)
  for (const v of axisTicks(p, 0, xmin, xmax)) {
    const sx = rect.x + ((v - xmin) / (xmax - xmin)) * rect.w;
    ctx.beginPath();
    ctx.moveTo(sx, rect.y + rect.h);
    ctx.lineTo(sx, rect.y + rect.h + 4);
    ctx.stroke();
    const half = (fmt(v).length * 0.6 * t.tick) / 2;
    if (sx - half < lastRight + 6) continue;
    ctx.fillText(fmt(v), sx, rect.y + rect.h + 6);
    lastRight = sx + half;
  }
  ctx.textAlign = "right";
  ctx.textBaseline = "middle";
  for (const v of axisTicks(p, 1, ymin, ymax)) {
    const sy = rect.y + rect.h - ((v - ymin) / (ymax - ymin)) * rect.h;
    ctx.beginPath();
    ctx.moveTo(rect.x - 4, sy);
    ctx.lineTo(rect.x, sy);
    ctx.stroke();
    ctx.fillText(fmt(v), rect.x - 7, sy);
  }
  // Axis titles.
  ctx.fillStyle = ink;
  ctx.font = monoFont(t.title);
  ctx.textAlign = "center";
  ctx.textBaseline = "bottom";
  const xt = withUnit(p.xLabel, p.xUnit);
  ctx.fillText(xt, rect.x + rect.w / 2, rect.y + rect.h + m.xTitleY);
  ctx.save();
  ctx.translate(m.yTitleX, rect.y + rect.h / 2);
  ctx.rotate(-Math.PI / 2);
  ctx.textBaseline = "top";
  const yt = withUnit(p.yLabel, p.yUnit);
  ctx.fillText(yt, 0, 0);
  ctx.restore();
}
