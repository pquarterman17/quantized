// The 2-D map's ⤓ export (MapStage). Vector by default (CLAUDE.md: carry
// over the MATLAB vector-output preference): PDF/SVG are rendered server-side
// by /api/export/map-figure (calc.figure_map) from the SAME regridded payload
// the canvas painted. PNG is that same figure rasterised (its style's colours, size and dpi, the
// markers and labels); the on-screen canvas grab is its own choice, "PNG of the screen" (S19: the
// one name gave a dark, screen-sized, ~60 dpi picture while PDF and SVG gave the styled figure).
//
// What the body carries from the view, so the figure reads like the canvas:
//   * the colormap, translated to matplotlib's name and orientation (the
//     canvas' `rdbu` runs blue -> red, which matplotlib calls `RdBu_r`);
//   * explicit colour limits, as a clamp of z (the canvas saturates there)
//     PLUS `z_limits`, the exact pair the canvas paints over
//     (`mapRender.effectiveColorLimits`) -- a clamp alone left matplotlib
//     normalising over the clamped data, so limits wider than the data
//     exported the full colormap (`tests/fixtures/wire/map_color_limits.json`);
//   * the log colour scale, as log10(z) with `colorbar_log10` so the bar
//     labels its decades by value like the canvas — the heatmap kind has no
//     log norm; non-positive cells become gaps, as the canvas leaves them;
//   * the contour overlay, as filled contours with the overlay's level count
//     and spacing (the route has no heatmap+contour kind);
//   * the frame: the canvas' letterboxed equal aspect for axes sharing a unit
//     (Qx/Qz), and the heatmap's axis span (calc frames it like the canvas).
//   * the committed slices and text labels the map shows (`mapSliceGeometry`).
// ROIs, the ruler and the sector wedge are tools, not part of the figure; the one exception is a polygon ROI's
// outline, drawn only when the Export map dialog's "Polygon outline" is Yes (default No).

import type { CellLabelOptions } from "../../lib/cellLabels";
import type { NativeCellGrid } from "../../lib/cellLabelsNative";
import type { MapScaleBar } from "../../lib/mapScaleBarOptions";
import type { ColormapName, RGB } from "../../lib/colormap";
import { exportMapFigure, type MapFigureSpec } from "../../lib/api/mapFigure";
import { shouldLockAspect } from "../../lib/mapAspect";
import type { CutSpace } from "../../lib/mapcuts";
import type { Map3dView } from "../../lib/mapView3d";
import type { MapAnnotation, MapSliceDef } from "../../lib/mapView";
import { interpolatedNote, type MapPayload } from "../../lib/mapdataFetch";
import { exportCanvasPng } from "../../lib/plotExport";
import { runCancellable } from "../../store/pendingOpActions";
import { askParams } from "../overlays/ParamDialog";
import { choose3d, FLAT_CHOICE, MAP3D_LABELS, MAP3D_MAX_POINTS, rawSource, sampleEvenly, view3dOptions, WATERFALL_MAX_LINES, type MapSource } from "./map3dRequest";
import { sameMap3d } from "../../lib/mapView3d";
import { canvasWithOutline } from "./mapPngOutline";
import { effectiveColorLimits, minPositive } from "./mapRender";
import { extBody } from "./map3dExt";
import { polygonRing, type Vertex } from "../../lib/roiPolygon";
import { mapMarks } from "./mapSliceGeometry";
import { peakMarkerXY } from "./mapRender";
import { mapExtent } from "./mapPageDraw";
import type { RsmPeak } from "../../lib/types";
import { type MapLook, pagePaletteInUse } from "../../lib/mapLook";
import { legacyContours, resolveContours } from "../../lib/mapLookContour";
import { lookBody, lookEnds } from "./mapLookExport";
import { FIGURE_STYLES } from "../workshops/figurebuilder/figureOutputConstants";
import { presetLabels } from "../../lib/figurePresets";
import { withUnit } from "../../lib/unitDisplay";
import type { StepStops } from "../../lib/mapPageView";

/** The route's `page`: the page's axis ends, increments, notes and colour scale, as the canvas draws them (`mapPageDraw.ts`). */
/** A banded scale goes out as its own colours and levels, not as the canvas's long stop list. The levels are in the
 *  exported grid's units, like `contour_levels`; where a log scale cannot place them, their ramp positions go instead. */
function pageColours(palette: readonly RGB[], hex: (c: number) => string, logZ: boolean): { palette: string[]; band_levels?: number[] } {
  const { bands } = palette as StepStops;
  const rgb = (bands?.colors ?? palette).map(([r, g, b]) => `#${hex(r)}${hex(g)}${hex(b)}`);
  if (!bands) return { palette: rgb };
  const levels = logZ ? bands.levels.map(Math.log10) : bands.levels;
  return { palette: rgb, band_levels: levels.every(Number.isFinite) ? levels : bands.edges };
}

/** The isoline levels the canvas draws over a framed heatmap (`mapRender.drawContours`), in the exported grid's units. */
function pageContour(p: MapPayload, view: MapExportView): number[] | undefined {
  if (view.look?.kind || !view.contour.on || !p.page?.frame) return undefined;
  // the toggle's own levels, none at the data's extremes (a line there is no contour; matplotlib would trace the plateau)
  const levels = legacyContours(view.contour.levelCount, view.contour.scale, view.logZ ? minPositive(p.zGrid) : p.zMin, p.zMax, view.logZ)?.levels;
  return levels && (view.logZ ? levels.map(Math.log10) : levels); // a log colour scale exports log10(z)
}

function pageBody(page: NonNullable<MapPayload["page"]>, palette: readonly RGB[] | undefined, logZ: boolean, contour?: number[]): NonNullable<MapFigureSpec["page"]> {
  const hex = (c: number) => c.toString(16).padStart(2, "0");
  return {
    ...(page.frame ? { frame: [...page.frame] } : {}),
    ...(page.steps[0] !== null ? { x_step: page.steps[0] } : {}),
    ...(page.steps[1] !== null ? { y_step: page.steps[1] } : {}),
    ...(palette ? pageColours(palette, hex, logZ) : {}),
    ...(contour ? { contour_levels: contour } : {}),
    notes: page.notes,
  };
}

export interface MapExportView {
  cmap: ColormapName;
  /** An imported Origin page's own colour list (stops), drawn while the default colormap is chosen (`lib/mapPageView.ts`). */
  palette?: readonly RGB[];
  /** The map's saved look, validated (`lib/mapLook.ts`): palette extras and the colour bar. */
  look?: MapLook;
  logZ: boolean;
  /** A null side is auto for that side (half-open, `lib/axisLim.ts`). */
  colorLimits: readonly [number | null, number | null] | null;
  contour: { on: boolean; levelCount: number; scale: "linear" | "log" };
  /** Cell-value labels on the map (`MapViewState.cellLabels`); absent = none. */
  cellLabels?: CellLabelOptions;
  /** The map's scale bar (`MapViewState.scaleBar`); absent = none. */
  scaleBar?: MapScaleBar;
  /** The measured cells those labels describe (null/absent: label the grid sent). */
  cellNative?: NativeCellGrid | null;
  /** The map's committed slices and text labels, and the axis space shown. */
  /** Static 3-D view: the figure is the surface / scatter / waterfall the stage
   *  previews (`map3dRequest.ts`), not the 2-D map. */
  view3d?: Map3dView;
  /** The map's raw columns and picks: a 3-D scatter of data that is NOT
   *  gridded plots these original points, not the regridded surface. */
  source?: MapSource;
  /** The closed polygon ROI shown over this map (data coordinates), drawn in the figure when the
   *  export dialog's "Polygon outline" is Yes (`calc.figure_map_polygon`). */
  polygon?: readonly Vertex[];
  /** The peak table found for THIS map (the canvas draws a cross and the name at each): the vector figure gets them too. */
  peaks?: readonly RsmPeak[];
  marks?: { slices: readonly MapSliceDef[]; annotations: readonly MapAnnotation[]; space: CutSpace | null };
}

export interface MapExportOptions {
  fmt: string;
  style: string;
  title: string;
  filename: string;
}

function zCell(v: number | null, view: MapExportView): number | null {
  if (v == null || !Number.isFinite(v)) return null;
  // The canvas drops a non-positive cell under log BEFORE any limit applies.
  if (view.logZ && v <= 0) return null;
  let z = v;
  // Colour limits saturate the COLOUR in 2-D. In 3-D z is the height: it goes out
  // unchanged and `z_limits` alone sets the colour range, so a limit never
  // flattens the data.
  if (view.colorLimits && !view.view3d) {
    // Only a typed side saturates; an auto side is the data's own extent.
    const [lo, hi] = view.colorLimits;
    // a colour given to cells beyond an end (the look's under / over) needs them left where they are
    const ends = lookEnds(view.look);
    if (hi !== null && !ends.over) z = Math.min(hi, z);
    if (lo !== null && !(view.logZ && lo <= 0) && !ends.under) z = Math.max(lo, z);
  }
  return view.logZ ? Math.log10(z) : z;
}

/** The colour range the canvas paints for explicit limits, in the body's z
 *  units (log10 under a log colour scale); null for auto. `mapRender.draw`'s
 *  own `effectiveColorLimits` call, so the two cannot disagree. */
function zLimits(p: MapPayload, view: MapExportView): [number, number] | null {
  if (!view.colorLimits) return null;
  const lim = effectiveColorLimits(
    [view.colorLimits[0], view.colorLimits[1]],
    view.logZ ? minPositive(p.zGrid) : p.zMin,
    p.zMax,
    view.logZ,
  );
  return lim && view.logZ ? [Math.log10(lim[0]), Math.log10(lim[1])] : lim;
}

export interface PointStats {
  /** Rows in the file, rows usable (finite; positive under log), rows sent. */
  total: number;
  valid: number;
  sent: number;
}

/** Row indices of the raw points that can be drawn, then sampled to at most
 *  MAP3D_MAX_POINTS evenly (first and last kept, order kept) -- the server's own
 *  `decimate` rule, so a 465k-point cloud neither costs a 20 s render nor a 10 MB
 *  request. */
function sampledPoints(raw: { x: number[]; y: number[]; z: number[] }, view: MapExportView): { rows: number[]; stats: PointStats } {
  const valid: number[] = [];
  raw.z.forEach((v, i) => {
    if (zCell(v, view) !== null && Number.isFinite(raw.x[i]) && Number.isFinite(raw.y[i])) valid.push(i);
  });
  const rows = valid.length <= MAP3D_MAX_POINTS ? valid : sampleEvenly(valid, MAP3D_MAX_POINTS);
  return { rows, stats: { total: raw.z.length, valid: valid.length, sent: rows.length } };
}

export const pointStats = (raw: { x: number[]; y: number[]; z: number[] }, view: MapExportView): PointStats => sampledPoints(raw, view).stats;

/** The raw measured points as the route's scattered source: every kept point
 *  goes out unchanged (no grid, no resampling; z unclamped in 3-D). */
function pointsBody(raw: { x: number[]; y: number[]; z: number[] }, view: MapExportView) {
  const { rows, stats } = sampledPoints(raw, view);
  return {
    x_axis: rows.map((i) => raw.x[i]),
    y_axis: rows.map((i) => raw.y[i]),
    z_values: rows.map((i) => zCell(raw.z[i], view) as number),
    contour_source: "points",
    ...(stats.sent < stats.valid ? { note: `Plotting ${stats.sent.toLocaleString("en-US")} of ${stats.valid.toLocaleString("en-US")} points, evenly sampled.` } : {}),
  };
}

/** The contours the figure draws: the look's kind with its levels, else (a map that names no kind) what the canvas draws for the
 *  Contour toggle, the heat map with its lines. A page's frame keeps its own lines (`pageContour`). */
export function contoursOf(p: MapPayload, view: MapExportView) {
  const zMin = view.logZ ? minPositive(p.zGrid) : p.zMin;
  const legacy = { count: view.contour.levelCount, scale: view.contour.scale };
  return resolveContours(view.look, legacy, zMin, p.zMax, view.logZ) ?? (view.contour.on && !view.look?.kind && !p.page?.frame ? legacyContours(legacy.count, legacy.scale, zMin, p.zMax, view.logZ) : null);
}

/** The peak markers that sit on this map, as the route's marker labels (data coordinates, off-map ones left out). */
function peakLabels(p: MapPayload, peaks: readonly RsmPeak[] | undefined): { x: number; y: number; text: string; marker: true }[] {
  const e = mapExtent(p);
  const [x0, x1, y0, y1] = [Math.min(e.xmin, e.xmax), Math.max(e.xmin, e.xmax), Math.min(e.ymin, e.ymax), Math.max(e.ymin, e.ymax)];
  return (peaks ?? []).flatMap((peak) => {
    const xy = peakMarkerXY(peak, p.xLabel, p.yLabel);
    return xy && xy[0] >= x0 && xy[0] <= x1 && xy[1] >= y0 && xy[1] <= y1 ? [{ x: xy[0], y: xy[1], text: peak.classification, marker: true as const }] : [];
  });
}

/** The /api/export/map-figure body for what this map is showing. Pure. */
export function mapFigureBody(p: MapPayload, view0: MapExportView, o: MapExportOptions): MapFigureSpec {
  const v3 = view0.view3d;
  // Vectors come from their own columns (`map3dExt.extBody`): no grid, no log z, no
  // colour range, and the map's interpolation note does not describe them.
  const vec = v3?.kind === "vectors3d";
  const view = vec ? { ...view0, logZ: false, colorLimits: null } : view0;
  const zLabel = v3 ? withUnit(v3.zLabel || p.zLabel, v3.zUnit || p.zUnit) : withUnit(p.zLabel, p.zUnit);
  const limits = zLimits(p, view);
  // Slices, labels and the contour overlay are 2-D marks; a 3-D figure has none.
  const marks = view.marks && !v3 ? mapMarks(p, view.marks.slices, view.marks.annotations, view.marks.space) : null;
  const raw = rawSource(p, view);
  const labels = [...(marks?.labels ?? []), ...(v3 ? [] : peakLabels(p, view.peaks))];
  const contour = v3
    ? {
        // The interactive view's camera (`Map3D/`, `lib/project3d.ts`): the
        // figure is the view on screen, angles and zoom alike.
        kind: v3.kind, view_elev: v3.elev, view_azim: v3.azim, view_zoom: v3.zoom,
        ...(v3.kind === "waterfall" ? { max_lines: WATERFALL_MAX_LINES } : {}),
        ...(v3.kind === "scatter3d" && v3.dropLines ? { drop_lines: true } : {}),
      }
    : view.contour.on && !p.page?.frame && !view.look?.kind && raw // a page's frame keeps the heatmap and draws the lines over it (page.contour_levels)
    ? {
        kind: "contourf",
        levels: view.contour.levelCount,
        // A log colour scale already sends log10(z): linear levels over it ARE
        // log-spaced, and a second log would be applied to exponents.
        level_scale: view.logZ ? "linear" : view.contour.scale,
      }
    : { kind: "heatmap" };
  const data = raw ? pointsBody(raw, view) : vec ? {} : {
    x_axis: p.xAxis,
    y_axis: p.yAxis,
    z_grid: p.zGrid.map((row) => row.map((v) => zCell(v, view))),
  };
  const ext = v3 ? extBody(v3, data as Pick<MapFigureSpec, "z_grid" | "z_values">, view.source, view.logZ) : {};
  return {
    ...data,
    // Bars and vectors (`map3dExt.ts`): their own options, and the vectors' columns.
    ...ext,
    ...(limits ? { z_limits: limits } : {}),
    // The canvas letterboxes a map whose axes share a unit (`mapRender.plotRect`).
    ...(!v3 && shouldLockAspect(p.xUnit, p.yUnit) ? { equal_aspect: true } : {}),
    ...(marks?.lines.length ? { lines: marks.lines } : {}),
    ...(labels.length ? { labels } : {}),
    ...(p.page && !v3 && !raw ? { page: pageBody(p.page, pagePaletteInUse(view.cmap, view.palette, view.look), view.logZ, pageContour(p, view)) } : {}),
    ...(view.polygon && !v3 && polygonRing(view.polygon) ? { polygon: view.polygon.map(([x, y]) => [x, y]) } : {}),
    // The export prints the grid it is given, which a log scale (log10) or colour limits (clamped)
    // change: send the raw values then, as the canvas prints them.
    ...(view.cellLabels && !v3 && !raw ? {
      cell_labels: {
        format: view.cellLabels.format,
        precision: view.cellLabels.precision,
        ...(p.page?.frame ? { outer: true } : {}),
        ...(view.cellNative
          ? { native: { x_axis: view.cellNative.xAxis, y_axis: view.cellNative.yAxis, values: view.cellNative.values } }
          : view.logZ || view.colorLimits ? { values: p.zGrid } : {}),
      },
    } : {}),
    // The bar reads the X axis' data units: the unit rides along for the automatic label.
    ...(view.scaleBar && !v3 ? { scale_bar: { ...view.scaleBar, ...(p.xUnit ? { unit: p.xUnit } : {}) } } : {}),
    ...contour,
    ...(p.interpolated && !raw && !ext.contour_source ? { note: interpolatedNote(p.interpolated.nPoints) } : {}),
    fmt: o.fmt,
    style: o.style,
    ...lookBody(view.cmap, view.palette ?? null, view.logZ, view.look, v3 || raw ? null : contoursOf(p, view)),
    title: o.title,
    x_label: withUnit(p.xLabel, p.xUnit),
    y_label: withUnit(p.yLabel, p.yUnit),
    // The canvas bar's title, and its decade labels by value (not exponent).
    z_label: view.logZ ? `${zLabel} — log` : zLabel,
    ...(view.logZ ? { colorbar_log10: true } : {}),
    filename: o.filename,
  };
}

/** The dialog's choice for the canvas grab (a "png" is the styled figure like the PDF and the SVG). */
export const SCREEN_PNG = "screen-png";

export interface RunMapExportArgs {
  canvas: HTMLCanvasElement | null;
  payload: MapPayload | null;
  /** The map is regridding: `payload` (and the canvas) still show the
   *  PREVIOUS dataset/channels, so neither may go out under `stem`/`view`. */
  loading?: boolean;
  view: MapExportView;
  /** Filename stem (the dataset name without its extension). */
  stem: string;
  setStatus: (msg: string, tone?: "ok" | "danger") => void;
  /** Commit the 3-D choice made in the dialog to the figure state (undoable),
   *  so the on-screen preview becomes exactly the figure that is exported. */
  setView3d?: (v: Map3dView | undefined) => void;
}

/** Ask for format/style/title, then export: vector through the backend, PNG
 *  from the canvas. A cancelled dialog does nothing. */
export async function runMapExport({ canvas, payload, loading, view, stem, setStatus, setView3d }: RunMapExportArgs): Promise<void> {
  if (loading) {
    setStatus("map export waits — the map is still loading");
    return;
  }
  const v3 = view.view3d;
  const params = await askParams("Export map", [
    {
      key: "fmt",
      label: "Format",
      type: "select",
      default: "pdf",
      options: ["pdf", "svg", "png", SCREEN_PNG],
      optionLabels: { pdf: "pdf", svg: "svg", png: "png", [SCREEN_PNG]: "PNG of the screen" },
      hint: "PDF, SVG and PNG are the same figure, in the chosen style. \"PNG of the screen\" saves the canvas as it looks now, at its screen size",
    },
    {
      key: "view", label: "View", type: "select", default: v3 ? MAP3D_LABELS[v3.kind] : FLAT_CHOICE,
      options: [FLAT_CHOICE, ...Object.values(MAP3D_LABELS)],
      hint: "Surface / 3-D scatter / 3-D waterfall are static server renders; the choice is kept with the map",
    },
    { key: "elev", label: "Elevation (°)", type: "number", default: v3?.elev ?? 30, hint: "3-D views: -90 to 90" },
    { key: "azim", label: "Azimuth (°)", type: "number", default: v3?.azim ?? -60, hint: "3-D views: -360 to 360" },
    ...(view.polygon && !v3 ? [{ key: "polygon", label: "Polygon outline", type: "select" as const, default: "No", options: ["No", "Yes"], hint: "Draw the polygon ROI over the map (PDF / SVG / PNG in data coordinates; a PNG of the screen strokes it on the canvas)" }] : []),
    { key: "style", label: "Style", type: "select", default: v3?.style ?? "default", options: FIGURE_STYLES, optionLabels: presetLabels(FIGURE_STYLES) },
    { key: "title", label: "Title", type: "text", default: v3?.title ?? "" },
  ], { confirmLabel: "Export" });
  if (!params) return;
  const filename = `${stem}_map`;
  const chosen = typeof params.fmt === "string" ? params.fmt : "pdf";
  const fmt = chosen === SCREEN_PNG ? "png" : chosen; // the figure's format; the screen grab is made below
  const style = typeof params.style === "string" ? params.style : "default";
  const title = typeof params.title === "string" ? params.title.trim() : "";
  const choice = choose3d(v3, {
    view: String(params.view), elev: Number(params.elev), azim: Number(params.azim), style, title,
  });
  if (!choice.ok) {
    setStatus(`map export refused — ${choice.error}`, "danger");
    return;
  }
  const next3d = choice.view3d;
  // The dialog's view choice is kept with the map only once the export went
  // through: a failed or cancelled export leaves the figure state alone.
  const keep = () => {
    if (!sameMap3d(v3, next3d)) setView3d?.(next3d);
  };
  if (chosen === SCREEN_PNG && !next3d) {
    if (canvas && params.polygon === "Yes" && view.polygon) {
      // The canvas was painted for its host's CSS size (mapRender.paint).
      const host = { w: canvas.parentElement?.clientWidth || 600, h: canvas.parentElement?.clientHeight || 400 };
      const drawn = payload ? canvasWithOutline(canvas, payload, view.polygon, host) : { problem: "nothing is mapped yet" };
      if ("problem" in drawn) {
        setStatus(`map export refused — ${drawn.problem}`, "danger");
        return;
      }
      exportCanvasPng(drawn, `${filename}.png`);
    } else if (canvas) exportCanvasPng(canvas, `${filename}.png`);
    keep();
    return;
  }
  if (!payload) {
    setStatus("map export failed — nothing is mapped yet", "danger");
    return;
  }
  const body = mapFigureBody(
    payload,
    { ...view, view3d: next3d, polygon: params.polygon === "Yes" ? view.polygon : undefined },
    next3d ? view3dOptions(next3d, fmt, filename) : { fmt, style, title, filename },
  );
  try {
    const done = await runCancellable("Exporting map…", (signal) => exportMapFigure(body, signal));
    if (done) keep();
    setStatus(done ? `exported ${filename}.${fmt}` : "export cancelled");
  } catch (e) {
    setStatus(`map export failed — ${e instanceof Error ? e.message : "unknown error"}`, "danger");
  }
}
