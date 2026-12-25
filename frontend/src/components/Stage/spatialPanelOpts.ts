// The uPlot options of ONE spatial multi-panel cell (the hook's per-panel build, moved out of
// `useMultiPanelStage.ts` so the hook stays under its pin). `band` is the page's band plan
// (`lib/panelBandScale.ts`): null draws the panel at the default bands, exactly as before.
import type uPlot from "uplot";

import { inheritedAxisFormat } from "../../lib/axisFormat";
import { secondaryAxisFromPanel } from "../../lib/axisspec";
import { buildPanelOpts } from "../../lib/insetAxes";
import { spatialCellStyling, type SpatialPanel } from "../../lib/multipanel";
import { bandBases, fitTitlesToBands } from "../../lib/axisTitleBand";
import { scalePanelAxes, type BandPlan } from "../../lib/panelBandScale";
import { pageTextScale, scaledNotes } from "../../lib/panelTextScale";
import type { AxisFormat } from "../../lib/types";
import type { PixelRect } from "../../lib/panelLayout";
import { frameReadyHook } from "../../lib/plotFrameDraw";
import { plotAreaFillHook } from "./pageBackdrop";
import { scaleFromLog } from "../../lib/plotview";
import type { PlotPayload } from "../../lib/plotdata";
import { PATH_BUILDER_OPTS } from "../../lib/uplotPaths";
import { pageInkColor } from "../../lib/pageInk";
import { frameVarsPlugin } from "../../lib/uplotFrameVars";
import { resolvePlotBg, type BuildOptsArgs } from "../../lib/uplotOpts";
import { boxCursor, panelRangeSelect } from "./panelBoxSelect";
import type { SpatialFetch } from "./spatialPanelFetch";

/** The window-level settings every cell shares (the hook's own params, passed through). */
export type SpatialCellCtx = Pick<
  BuildOptsArgs,
  "showGrid" | "fontSize" | "baseLineWidth" | "defaultTrace" | "tool" | "onReadout" | "bg"
> & {
  xFmt: AxisFormat;
  yFmt: AxisFormat;
  axisBox: boolean | undefined;
  autoSeriesStyles: boolean | number;
  syncKey: string;
  onPanelBox?: Parameters<typeof panelRangeSelect>[0];
  /** The page has a background colour: each plot area is painted with the plot background over it, as the export does. */
  pageBackground?: string;
};

export function spatialPanelOpts(
  p: SpatialPanel,
  entry: SpatialFetch,
  i: number,
  rect: PixelRect,
  suppressedX: boolean,
  ctx: SpatialCellCtx,
  band: BandPlan | null,
  /** The panel's Y title is drawn by the page text layer, over a group of panels (`lib/panelSharedTitle.ts`). */
  sharedTitle = false,
  /** The rect is a decoded frame (the plot area), not a grid cell: its titles run along the plot, the bands lie outside it. */
  framed = false,
): { opts: uPlot.Options; legendEntries: ReturnType<typeof spatialCellStyling>["legendEntries"]; yTitle: string } {
  const { payload: pp, errorBars, errorSpans } = entry;
  const { baseLineWidth } = ctx;
  // Item A: styles/labels line up with the SAME hidden-filtered channel
  // order the payload was fetched in (`spatialPlottedChannels`), not
  // the raw `p.yKeys` (which still includes a dropped error column).
  const { cellStyles, cellLabels, cellCycle, legendEntries } = spatialCellStyling(p, ctx.autoSeriesStyles);
  const opts = buildPanelOpts(pp as PlotPayload, {
    width: rect.width,
    height: rect.height,
    ...(framed ? { titleRooms: [rect.width, rect.height] as const } : {}),
    // This panel's axis type is Origin's own decoded boolean (no
    // reciprocal concept — SpatialPanel stays log-only) — bridge via
    // scaleFromLog (MAIN #12 back-compat helper), same as the
    // single-plot Origin-apply path in store/useApp.ts.
    yScale: scaleFromLog(p.yLog),
    xScale: scaleFromLog(p.xLog),
    xLim: p.xLim,
    yLim: p.yLim,
    xStep: p.xStep,
    yStep: p.yStep,
    thinFixedSteps: true,
    // This panel's OWN merged y2 overlay, when one was paired in (decode-plan #36 residual) —
    // mirrors the single-plot double-Y apply's y2Lim/y2Scale/y2Step/y2AxisLabel, scoped to this cell.
    y2Lim: p.y2Lim ?? null,
    // #54 pass B: the y2Log -> AxisScale bridge lives in the shared
    // adapter (lib/axisspec.secondaryAxisFromPanel), so this render
    // path and the page-export path convert a decoded panel the SAME
    // way instead of each spelling out `scaleFromLog` themselves.
    y2Scale: secondaryAxisFromPanel(p).scale,
    y2Step: p.y2Step ?? null,
    y2AxisLabel: p.y2AxisLabel,
    xFmt: { ...ctx.xFmt, ...p.fmt?.x } as AxisFormat, // + this layer's own "Divide by" (SpatialPanel.fmt)
    yFmt: { ...ctx.yFmt, ...p.fmt?.y } as AxisFormat,
    y2Fmt: p.fmt?.y2 ? ({ ...inheritedAxisFormat(ctx.yFmt), ...p.fmt.y2 } as AxisFormat) : undefined, // over what a right axis inherits, as the export
    showGrid: p.showGrid ?? ctx.showGrid,
    axisBox: ctx.axisBox,
    fontSize: ctx.fontSize,
    baseLineWidth, // the window's own, already computed by `canvasLineWidth` upstream
    defaultTrace: ctx.defaultTrace,
    tool: ctx.tool,
    onRangeSelect: panelRangeSelect(ctx.onPanelBox, "spatial", i, pp),
    onReadout: ctx.onReadout,
    // The page's band scale shrinks the markers with the text (the export does the same).
    seriesStyles: band && band.scale < 1
      ? cellStyles.map((st) => (st?.marker && st.markerSize ? { ...st, markerSize: Math.max(2, st.markerSize * band.scale) } : st))
      : cellStyles,
    seriesCycle: cellCycle,
    seriesLabels: cellLabels,
    // Item A (PNR.opj Book14 Graph11 repro): draw whiskers for this
    // panel's Y-error-designated columns instead of the multi-panel
    // path silently rendering them (or, pre-fix, nothing at all).
    errorBars, errorSpans,
    // Item B: faithful per-layer x title (null = Origin decoded an
    // explicitly blank title — force blank, never synthesize).
    xAxisLabel: p.xAxisLabel,
    yAxisLabel: sharedTitle ? null : p.yAxisLabel,
    // Each panel's OWN layer's floating text (fix #5 — a multi-panel
    // apply used to drop every layer's annotations).
    // the page's free text shrinks with the page's band scale, as its titles do (`lib/panelTextScale.ts`)
    annotations: scaledNotes(p.annotations, pageTextScale(band)) as typeof p.annotations,
    // Already-decoded Rect* bands, scoped to this layer's own data
    // coordinates. The shared plugin draws them behind grid/data.
    regionShades: p.regionShades,
    refLines: p.refLines, // the layer's own Origin reference lines (static: no drag on a page panel)
    shapes: p.shapes,
    bg: ctx.bg,
    pageInk: pageInkColor(ctx.pageBackground),
    ...PATH_BUILDER_OPTS,
  }, !!p.inset);
  const yAx = opts.axes?.[1] as { label?: unknown; _qzFull?: string } | undefined; // the title as drawn, before the fit wrapped it (axisTitleFit)
  const yTitle = yAx?._qzFull ?? (typeof yAx?.label === "string" ? yAx.label : "");
  opts.cursor = boxCursor(opts, ctx.tool, { key: ctx.syncKey }); // a Select rows box belongs to its own panel
  // uPlot's sync mirrors a zoom of one panel's X and Y scale onto every panel of the group, and (with its scales off) still moves every panel's
  // crosshair to the same pixel: these are independent panels of other data, so it is off. The panels that share a range (a flush stack, a link)
  // keep their zoom AND their crosshair in step through `spatialLinkSync`, the one mechanism.
  opts.cursor = { ...opts.cursor, sync: { ...opts.cursor.sync!, scales: [null, null] as unknown as [string, string], filters: { pub: () => false, sub: () => false } } };
  // the cell finds its plot again for a double-click on a curve (`spatialPanelHit`)
  opts.hooks = { ...opts.hooks, ready: [...(opts.hooks?.ready ?? []), (u) => void Object.assign(u.root, { qzPlot: u, qzIndex: i })] };
  if (ctx.pageBackground) opts.hooks = { ...opts.hooks, drawClear: [plotAreaFillHook(resolvePlotBg(ctx.bg).axesBg), ...(opts.hooks.drawClear ?? [])] }; // P82: a plot area lies over the page colour
  if (p.frame) opts.hooks = { ...opts.hooks, ready: [...(opts.hooks.ready ?? []), frameReadyHook(p.frame)] }; // its own frame (P91)
  // Only a panel that actually owns decoded legend content needs the
  // frame-variable bridge. Keeping it conditional leaves every other
  // spatial uPlot's plugin set byte-for-byte unchanged.
  if (legendEntries.length > 0 || p.legendTitle) {
    opts.plugins = [...(opts.plugins ?? []), frameVarsPlugin(".qzk-spatial-panel")];
  }
  // The page's band scale: smaller bands and fonts, and (past the floor) dropped tick labels or titles, or a shortened title.
  if (band) {
    // the scaled band may no longer hold a wrapped title: smaller, then one ellipsized line (never over the panel below)
    const unscaled = bandBases(opts);
    scalePanelAxes(opts, band.scale, { drop: band.xDrop[i] ?? 0, chars: band.xChars[i] ?? null, fit: band.xFit?.[i] }, { drop: band.yDrop[i] ?? 0, chars: band.yChars[i] ?? null, fit: band.yFit?.[i] });
    fitTitlesToBands(opts, unscaled, band.scale);
  }
  // Item B: blank x tick values + title on every panel with a flush
  // shared-x neighbor directly below it (only the run's bottom panel
  // keeps them) — same idiom the plain per-channel stack mode already
  // uses for its own bottom-panel-only x labels.
  if ((suppressedX || band?.lost?.includes(i)) && opts.axes?.[0]) {
    opts.axes[0] = { ...opts.axes[0], label: undefined, values: (_u, splits) => splits.map(() => "") };
  }
  return { opts, legendEntries, yTitle };
}
