// The screen-parity OVERRIDE projection (MAIN #18 and its successors): one
// `PlotView` -> the `FigureOverrides` bag every export request carries. Split
// out of lib/figureSpec.ts, which sits on the general 500-line .ts ceiling with
// FOUR lines of headroom (the guard counts `src.split("\n").length`, i.e. `wc -l`
// plus one for the trailing newline — so 495 counts as 496, not 495; the first
// cut of this header said five) — P3.3's auto dash/marker cycle had to be threaded
// through both of that file's entry points, so this cohesive block moved out to
// fund it rather than the ceiling moving up. Nothing about the projection
// changed — only the module name its three importers reach for
// (`figureSpec.ts`, `figurebuilder/canonicalOverrides.ts`, and
// `exportFigureCommand.test.ts`, which pulls `liveViewOverrides` in by name).
//
// Deliberately NOT here: `error_spans`. Error-bar concepts have no override
// representation at all — they ride their own request field, built by
// `figureSpec.exportErrorSpans`. See `viewOverrides`' own doc below.

import type { HalfLim } from "./axisLim";
import type { StoreGet } from "./exportActive";
import { annotationSizePt, compactOverrides, legendPosToLoc, type FigureOverrides } from "./figureOverrides";
import { FRAME_PT } from "./panelFrame";
import { layersWire } from "./graphLayersWire";
import { insetWire } from "./inset";
import { regionShadesWire } from "./regionShadeWire";
import { noteLookWire, noteWidth } from "./noteLookWire";
import { refLineLookWire } from "./refLineLookWire";
import { shapeLookWire } from "./shapeLookWire";
import { overlaysWire, overlayViewRefusal } from "./plotOverlays";
import { isMeasureKind, measureFields } from "./shapeMeasureFields";
import { marginFractions, pageSizeInches } from "./pageGeometry";
import type { PlotView } from "./plotview";
import { screenFontPt } from "./plotStyleExport";
import type { Dataset } from "./types";
import { getFitAnnotationLink, fitAnnotationLinkIds } from "../store/fitAnnotationLinks";
import { useApp } from "../store/useApp";


/** Screen-parity overrides (MAIN #18): annotations (with their pointer-tool
 *  `size` override) + the legend's screen position — free `legendXY`
 *  (fractions) maps to matplotlib's `loc: "custom"` + `anchor`
 *  (`calc.figure_overrides`' pre-existing #14 drag-to-place handling); a
 *  corner `legendPos` maps through `legendPosToLoc`. A page-anchored
 *  annotation (MAIN #21) carries `anchor: "page"` through so the backend
 *  renders it as figure-fraction placement instead of axes-data coords —
 *  see `calc.figure_overrides._apply_overrides`'s y-flip. MAIN #27 adds
 *  `shapes` (drawn arrow/line/rect/ellipse marks) and an annotation's
 *  `frame` ("text box") — see `calc.figure_shapes._apply_shapes`.
 *  The same override carries live finite x/y limits, grid, axis-box spines,
 *  and log minor-tick state through fields the backend already supports.
 *  A live secondary-axis range (`y2Lim`) rides `y2_lim` through this SAME
 *  override mechanism (only meaningful alongside a request that also sets
 *  `y2_keys`). Export-fidelity gap (2026-08-11) closed: `refLines` and
 *  `regionShades` now ride `ref_lines`/`region_shades` the same way —
 *  see `calc.figure_decor`. Error-bar concepts remain unsupported HERE
 *  (they ride a separate `error_spans` field built by `exportErrorSpans`
 *  below, not this override object). */
export function viewOverrides(st: Pick<
  PlotView,
  | "legendTitle"
  | "showLegend"
  | "legendFrameXY"
  | "legendXY"
  | "legendPos"
  | "annotations"
  | "shapes"
  | "refLines"
  | "regionShades"
  | "xLim"
  | "yLim"
  | "y2Lim"
  | "showGrid"
  | "showAxisBox"
  | "plotFrame"
  | "xScale"
  | "yScale"
  | "xReversed"
  | "exchangeXY"
  | "insetMode"
  | "inset"
> & Partial<Pick<PlotView, "plotTemplate" | "layers" | "overlays" | "waterfall" | "waterfallDx" | "seriesStyles">>,
// The graph layers' curves read their LIVE sources (lib/graphLayers.ts).
datasets: readonly Dataset[] = useApp.getState().datasets,
): FigureOverrides | undefined {
  // Decode #52: the legend title (Origin's bold header) rides the legend
  // override so vector export matches the screen's static legend.
  const legendTitle = st.legendTitle ? { title: st.legendTitle } : {};
  // Precedence matches the screen (decode #52): a frame anchor (`legendFrameXY`,
  // an AXES fraction — `loc: "axes"`, exact via ax.transAxes) beats a free
  // container fraction (`legendXY` → figure-fraction `loc: "custom"`, MAIN #14),
  // which beats the corner preset.
  const legend: FigureOverrides["legend"] = st.showLegend
    ? st.legendFrameXY
      ? { show: true, loc: "axes", anchor: st.legendFrameXY, ...legendTitle }
      : st.legendXY
        ? { show: true, loc: "custom", anchor: st.legendXY, ...legendTitle }
        : { show: true, loc: legendPosToLoc(st.legendPos), ...legendTitle }
    : { show: false };
  const annotations = st.annotations
    .filter((a) => Number.isFinite(a.x) && Number.isFinite(a.y))
    .map((a) => ({
      x: a.x,
      y: a.y,
      text: a.text,
      ...(a.size ? { size: annotationSizePt(a.size) } : {}),
      ...noteLookWire(a.look), // the note's own colour (F-471) and the popup's look: family, bold, italic, rotation; on the wire only, never a saved override
      ...(a.anchor === "page" ? { anchor: "page" as const } : {}),
      ...(a.frame ? { frame: noteWidth(a.look) === undefined ? a.frame : { ...a.frame, width: noteWidth(a.look) } } : {}),
      ...(a.dot === false ? { dot: false as const } : {}),
      ...(a.corner ? { corner: /^(tc|bc|cc|tr|bl|br)$/.test(a.corner as string) ? a.corner : (true as const) } : {}),
    }));
  // Curve Fit's generated labels that nobody moved or restyled: the export places them for its own size.
  const generated = new Map<string, { x: number; y: number }>();
  for (const id of fitAnnotationLinkIds()) {
    const link = getFitAnnotationLink(id);
    if (link?.placed) generated.set(link.annotationId, link.placed);
  }
  const fitLabels = st.annotations
    .filter((a) => Number.isFinite(a.x) && Number.isFinite(a.y))
    .flatMap((a, i) => {
      const p = generated.get(a.id);
      return p && p.x === a.x && p.y === a.y && a.corner && !a.size ? [i] : [];
    });
  // MAIN #27: drawn shapes, wire-shaped (no `id` — the render request needs no
  // identity, unlike the screen's editable list).
  const shapes = st.shapes
    .filter((s) => [s.x1, s.y1, s.x2, s.y2].every(Number.isFinite))
    .map((s) => ({
      kind: s.kind,
      x1: s.x1,
      y1: s.y1,
      x2: s.x2,
      y2: s.y2,
      ...(s.anchor === "page" && !isMeasureKind(s.kind) ? { anchor: "page" as const } : {}),
      ...measureFields(s, s.kind),
      ...(s.stroke ? { stroke: s.stroke } : {}),
      ...(s.fill ? { fill: s.fill } : {}),
      ...(s.opacity != null ? { opacity: s.opacity } : {}),
      ...(s.width != null ? { width: s.width } : {}),
      ...(s.dash ? { dash: s.dash } : {}),
      ...shapeLookWire(s.look), // heads and dash style (plan item 56)
      pts: s.pts, // a many-point shape (sanitized on load: lib/plotviewDecor cleanPts)
    }));
  // Export-fidelity gap (2026-08-11): fixed X/Y reference lines (Hc/Tc
  // markers…), wire-shaped (no `id` — same reasoning as `shapes` above).
  const refLines = st.refLines
    .filter((r) => Number.isFinite(r.value))
    .map((r) => ({
      axis: r.axis,
      value: r.value,
      ...(r.label ? { label: r.label } : {}),
      ...refLineLookWire(r), // colour, width, dash, opacity, label place (plan item 56); the value stands in only for an empty label
      ...(r.groupId ? { group_id: r.groupId } : {}),
      ...(r.groupLabel ? { group_label: r.groupLabel } : {}),
      ...(r.stick ? { stick: {
        intensity: r.stick.intensity,
        baseline: r.stick.baseline,
        height: r.stick.height,
        color: r.stick.color,
        visible: r.stick.visible,
        show_label: r.stick.showLabel,
      } } : {}),
    }));
  // Filled region bands (Origin `Rect*` shading, decode-plan #41). `axis: 1`
  // rides through explicitly; 0/absent are equivalent (both mean primary to
  // every consumer, screen and backend alike) so both are omitted the same
  // way — `calc.figure_decor` resolves the axis-1-without-a-real-y2-axis
  // fallback on the backend itself, mirroring the screen's own
  // `regionShadePlugin` fallback, so this mapping does not need to know
  // whether `y2Keys` is actually set.
  const regionShades = regionShadesWire(st.regionShades);
  // A null side is auto for that side (half-open, P2.8 residual (b)) and rides
  // the wire as null: matplotlib's own `set_xlim(None, hi)` autoscales it.
  const finiteLim = (lim: HalfLim | null): HalfLim | undefined =>
    lim && lim.every((v) => v === null || Number.isFinite(v)) && lim.some((v) => v !== null) ? lim : undefined;
  return (
    compactOverrides({
      font_size: screenFontPt(st.plotTemplate), // Preferences ▸ Plot "Font size" (lib/plotStylePrefs), Screen template only
      legend,
      annotations,
      fit_labels: fitLabels.length ? fitLabels : undefined,
      shapes,
      ref_lines: refLines,
      region_shades: regionShades,
      x_lim: finiteLim(st.xLim),
      x_reversed: st.xReversed || undefined, // matplotlib invert_xaxis (calc/figure_overrides.py)
      exchange_xy: st.exchangeXY || undefined, // x and y swap (calc/figure_orient.py)
      y_lim: finiteLim(st.yLim),
      y2_lim: finiteLim(st.y2Lim),
      grid: st.showGrid,
      frame: st.plotFrame ? { ...(st.plotFrame.color ? { color: st.plotFrame.color } : {}), width_pt: st.plotFrame.width ?? FRAME_PT } : undefined, // lib/panelFrame.ts
      spines: { top: st.showAxisBox, right: st.showAxisBox },
      ticks: st.xScale === "log" || st.yScale === "log" ? { minor: true } : undefined,
      // The magnifier inset draws in the export as on screen (lib/inset.ts).
      inset: st.insetMode ? insetWire(st.inset) : undefined,
      // Inset graphs, images and tables, resolved as the screen draws them.
      layers: layersWire(st.layers, datasets),
      // Fit overlays ride only where the canvas draws them (the same refusals, `overlayViewRefusal`).
      overlays: overlayViewRefusal({ ...st, waterfall: st.waterfall ?? 0, waterfallDx: st.waterfallDx ?? 0, horizontalBars: Object.values(st.seriesStyles ?? {}).some((s) => s?.bars === "horizontal") }) ? undefined : overlaysWire(st.overlays),
    }) ?? undefined
  );
}

/** Store facade retained for existing callers and tests. */
export function liveViewOverrides(s: StoreGet): FigureOverrides | undefined {
  return viewOverrides(s());
}

/** The view's overrides plus its page (#54 Stage 3): the window page's figsize
 *  and margins as `page_pad` (audit B3); no page = the preset + tight_layout.
 *  Moved out of `figureSpec.buildFigureSpecForView` (its module ceiling). */
export function pageViewOverrides(st: Parameters<typeof viewOverrides>[0] & Pick<PlotView, "pageSetup">): {
  pageSize: ReturnType<typeof pageSizeInches> | null;
  overrides: FigureOverrides | undefined;
} {
  const ps = st.pageSetup;
  if (!ps) return { pageSize: null, overrides: viewOverrides(st) };
  return { pageSize: pageSizeInches(ps), overrides: compactOverrides({ ...(viewOverrides(st) ?? {}), page_pad: marginFractions(ps) }) ?? undefined };
}
