// A small, self-contained uPlot for workshop panels (data + model, residual
// and diagnostic plots), built from a PlotPayload by lib/uplotOpts' buildOpts
// with the zoom tool, a grid and theme-reactive colours. Extracted from the
// reflectivity fit view (ReflFitPlots, P2.2) so the Curve Fit residual plots
// draw through the SAME component instead of a second copy. Optional `link`
// syncs the cursor and copies an x zoom across a group (reflFitResiduals'
// linkX).

import { useEffect, useRef } from "react";
import uPlot from "uplot";
import "uplot/dist/uPlot.min.css";

import type { PlotPayload } from "../../lib/plotdata";
import type { RefLine } from "../../lib/types";
import { seriesColor } from "../../lib/seriesStyleCycle";
import { seriesPoints } from "../../lib/markers";
import { buildOpts } from "../../lib/uplotOpts";
import { translucent } from "../../lib/uplotFill";
import { LINEAR_PATHS, POINTS_PATHS, STEPPED_MID_PATHS } from "../../lib/uplotPaths";
import { useApp } from "../../store/useApp";
import { drawEdgeLabels, drawShades, labelMargin, reportFrame, type EdgeLabel, type PlotFrame, type Shade } from "./smallUPlotExtras";
import { mountUPlot } from "../../lib/mountUPlot";
import { observeResize } from "../../lib/ownDocument";
import { plotRatio } from "../../lib/plotRatio";
import { restoreRestingCursor } from "../../lib/restingPointer";
export type { EdgeLabel, PlotFrame, Shade };

/** How one series is drawn: `index` is its palette position (the colour a header chip shows).
 *  `edge` draws nothing itself: it only bounds a band. Index-aligned with `payload.series`. */
export interface SeriesLook {
  index: number;
  edge?: boolean;
  /** A dashed line (the second stack of a mixture). */
  dash?: boolean;
  /** A cross section's own mark (lib/reflDataSets.ts `crossLook`): point shape, open or filled, and the line's width and dash. */
  shape?: "circle" | "triangle" | "downtriangle";
  hollow?: boolean;
  /** Drawn as steps, flat across each point, with no markers: counts per channel. */
  step?: boolean;
  width?: number;
  dashArray?: number[];
  /** The plain ink (the theme's text colour) instead of a palette colour: a profile every data set shares. */
  ink?: boolean;
  /** A muted tint of the colour (half transparent): a profile of a data set that is not the chosen one. */
  muted?: boolean;
}

/** A shaded band between two series (indices into `payload.series`). */
export interface BandSpec {
  hi: number;
  lo: number;
  index: number;
  alphaPct: number;
}

interface PlotProps {
  payload: PlotPayload;
  label: string;
  height: number;
  yLog?: boolean;
  /** Log Q axis (a small-angle fit plotted as the main plot is). */
  xLog?: boolean;
  refLines?: RefLine[];
  /** Plots sharing the Q axis: the cursor is synced and an x zoom is copied. */
  link?: { key: string; group: Set<uPlot>; onScale: (u: uPlot, key: string) => void };
  /** A diagnostic plot in a narrow panel: smaller text, thin axis bands and
   *  small markers, so the data area keeps most of a ~160 px height. */
  compact?: boolean;
  /** Per-series palette colours (and band edges); default is the plot's own cycle. */
  looks?: readonly SeriesLook[];
  bands?: readonly BandSpec[];
  /** The left axis shows ticks only at these values, each worded as given. */
  yTicks?: { at: readonly number[]; text: readonly string[] };
  /** The x axis keeps its grid but no tick labels and no title: a plot above another that shares its x axis (the lower one names it). */
  bareX?: boolean;
  /** The x axis has no title: its unit rides on the last tick label instead ("400 Å"). */
  xUnitOnTicks?: string;
  /** Plots that share an x axis must share its plot area: the same y-axis band (tick labels and title, px) and the same right margin
   *  (px), so the same Q is the same pixel in all of them. */
  yAxisSize?: number;
  rightPad?: number;
  /** A fixed X range (data units): held while something is dragged on the plot, so the axis never runs away under the pointer. */
  xRange?: readonly [number, number];
  /** A fixed Y range (data units); default autoranges. */
  yRange?: readonly [number, number];
  /** Names at the end of the curves, in the curves' colours, in a margin right of the plot area. */
  edgeLabels?: readonly EdgeLabel[];
  /** The title of the right-hand axis (series with `axis: 1`). */
  y2Title?: string;
  /** A fixed range of the right-hand axis (data units). */
  y2Range?: readonly [number, number];
  /** The title of the left axis, when it is not the one the series name. */
  yAxisLabel?: string;
  /** Told the plot area's pixels and x range after every draw, so a strip beneath can share the axis. */
  onFrame?: (frame: PlotFrame) => void;
  /** Ranges of x shaded softly behind the curves (the selected layer). */
  shades?: readonly Shade[];
  /** A click on the plot area (not a drag): the x value under it. */
  onPickX?: (x: number) => void;
  /** Error-bar magnitudes keyed by uPlot data column (1-based): vertical whiskers on those series. */
  errorBars?: Map<number, (number | null)[]>;
}

/** The theme's text colour, resolved for a canvas. */
function inkColour(): string {
  if (typeof document === "undefined") return "#888888";
  return getComputedStyle(document.documentElement).getPropertyValue("--text").trim() || "#888888";
}

/** The least distance between two tick labels of a given tick list, px. */
const TICK_GAP = 14;
/** A compact plot shorter than this (px) has no Y title: it would not fit and could only be cut. */
const TINY = 96;

/** Compact axis bands (px): the x tick row and an axis title. `buildOpts`
 *  reserves at least 50 + 30 px below the plot for the main graph's fonts,
 *  which left a 110 px residual plot under 20 px of data area — a flat line of
 *  markers with one tick. */
const COMPACT = { fontSize: 10, xTicks: 28, title: 18, titleLine: 13, marker: 4 } as const;

export default function SmallUPlot({ payload, label, height, yLog = false, xLog = false, refLines, link, compact = false, looks, bands, yTicks, yRange, xRange, yAxisSize, rightPad, bareX, xUnitOnTicks, edgeLabels, y2Title, y2Range, yAxisLabel, onFrame, shades, onPickX, errorBars }: PlotProps) {
  const theme = useApp((s) => s.theme);
  const accent = useApp((s) => s.accent);
  const hostRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const host = hostRef.current;
    if (!host) return;
    const width = host.clientWidth || 440;
    const opts = buildOpts(payload, {
      width,
      height,
      yScale: yLog ? "log" : "linear",
      xScale: xLog ? "log" : "linear",
      ...(y2Title ? { y2AxisLabel: y2Title } : {}),
      ...(yAxisLabel ? { yAxisLabel } : compact && height < TINY ? { yAxisLabel: " " } : {}),
      showGrid: true,
      tool: "zoom",
      onReadout: () => {},
      refLines,
      ...(errorBars ? { errorBars } : {}),
      linearPaths: LINEAR_PATHS,
      pointsPaths: POINTS_PATHS,
      // A title is wrapped to the room it really has: the plot less the compact bands.
      ...(compact ? { fontSize: COMPACT.fontSize, titleRooms: [width - 70, height - COMPACT.xTicks - COMPACT.title - 10] as const } : {}),
    });
    if (compact) {
      opts.axes?.forEach((a, i) => {
        const moreLines = (a as { _qzLines?: string[] })._qzLines?.length ?? 0; // a wrapped title's other lines (lib/axisTitleFit)
        a.labelSize = i === 1 && !yAxisLabel && height < TINY ? 0 : COMPACT.title + moreLines * COMPACT.titleLine; // a plot too short for its title has none: its chip says what it is
        if (i === 0) a.size = COMPACT.xTicks;
        if (i === 1 && yAxisSize) {
          a.size = yAxisSize - COMPACT.title;
          a.labelSize = COMPACT.title;
        }
        if (i === 0 && bareX) {
          a.size = 6;
          a.labelSize = 0;
          a.label = undefined;
          a.values = (_u, splits) => splits.map(() => "");
          a.ticks = { ...a.ticks, show: false };
        } else if (i === 0 && xUnitOnTicks) {
          const base = a.values;
          a.labelSize = 0;
          a.label = undefined;
          a.values = (u, splits, ...rest) => {
            const shown = typeof base === "function" ? (base as (u: uPlot, s: number[], ...r: unknown[]) => (string | number | null)[])(u, splits as number[], ...rest) : (splits as number[]).map(String);
            return shown.map((t, k) => (k === shown.length - 1 && t !== "" && t != null ? `${t} ${xUnitOnTicks}` : t));
          };
        }
      });
      opts.series.forEach((sr, i) => {
        if (i > 0 && payload.series[i - 1]?.kind === "points" && sr.points) sr.points = { ...sr.points, size: COMPACT.marker };
      });
    }
    // A "points" series is markers only: buildOpts gives it a series fill (the area under its
    // path), which in a scatter reads as a solid block under the data. Markers keep their own fill.
    opts.series.forEach((sr, i) => {
      if (i > 0 && payload.series[i - 1]?.kind === "points") sr.fill = undefined;
    });
    // A model line crosses the Q points only another channel has.
    opts.series.forEach((s, i) => {
      if (i > 0 && payload.series[i - 1]?.kind !== "points") s.spanGaps = true;
    });
    looks?.forEach((look, i) => {
      const sr = opts.series[i + 1];
      if (!sr) return;
      const base = look.ink ? inkColour() : seriesColor(look.index);
      const colour = look.muted ? translucent(base, 50) : base;
      if (look.edge) {
        sr.stroke = "transparent";
        sr.width = 0;
        sr.points = { show: false };
        sr.fill = undefined;
        return;
      }
      sr.stroke = colour;
      if (look.step) sr.paths = STEPPED_MID_PATHS;
      if (look.dash) sr.dash = [6, 4];
      if (look.dashArray?.length) sr.dash = look.dashArray;
      if (look.width != null && payload.series[i]?.kind !== "points") sr.width = look.width;
      if (look.shape) {
        // A cross section's mark: the shared marker builder draws the shape, filled or open, in the data set's colour.
        sr.points = { ...seriesPoints({ marker: true, markerShape: look.shape, markerFill: look.hollow ? "hollow" : "solid" }, "Scatter", colour, compact ? COMPACT.marker : 5), width: 1.4 };
      } else if (look.step) sr.points = { show: false };
      else if (sr.points?.show !== false) sr.points = { ...sr.points, stroke: colour, fill: colour };
    });
    if (bands?.length) {
      opts.bands = [
        ...(opts.bands ?? []),
        ...bands.map((b) => ({ series: [b.hi + 1, b.lo + 1] as [number, number], fill: translucent(seriesColor(b.index), b.alphaPct) })),
      ];
    }
    if (edgeLabels?.length) {
      const room = labelMargin(edgeLabels);
      opts.padding = [opts.padding?.[0] ?? null, room, opts.padding?.[2] ?? null, opts.padding?.[3] ?? null] as typeof opts.padding;
      opts.hooks = { ...opts.hooks, draw: [...(opts.hooks?.draw ?? []), drawEdgeLabels(edgeLabels)] };
    }
    if (shades?.length) opts.hooks = { ...opts.hooks, drawClear: [...(opts.hooks?.drawClear ?? []), drawShades(shades)] };
    if (onPickX) {
      opts.hooks = {
        ...opts.hooks,
        ready: [
          ...(opts.hooks?.ready ?? []),
          (u) => {
            let down: { x: number; y: number } | null = null;
            u.over.addEventListener("pointerdown", (e) => (down = { x: e.clientX, y: e.clientY }));
            u.over.addEventListener("pointerup", (e) => {
              const moved = down ? Math.hypot(e.clientX - down.x, e.clientY - down.y) > 4 : true;
              down = null;
              if (!moved && u.cursor.left != null && u.cursor.left >= 0) onPickX(u.posToVal(u.cursor.left, "x"));
            });
          },
        ],
      };
    }
    if (onFrame) opts.hooks = { ...opts.hooks, draw: [...(opts.hooks?.draw ?? []), reportFrame(onFrame)] };
    // What is really drawn, readable from outside (the specs compare handles and plots against it): the plot area and the ranges.
    opts.hooks = {
      ...opts.hooks,
      draw: [
        ...(opts.hooks?.draw ?? []),
        (u) => {
          const dpr = plotRatio(u);
          const r = (k: string): string => (u.scales[k]?.min != null ? `${u.scales[k].min},${u.scales[k].max}` : "");
          const d = host.dataset;
          d.qzBox = `${u.bbox.left / dpr},${u.bbox.top / dpr},${u.bbox.width / dpr},${u.bbox.height / dpr}`;
          d.qzX = r("x");
          d.qzY = r("y");
          d.qzY2 = r("y2");
        },
      ],
    };
    // These plots are rebuilt for every new payload or height: a crosshair under a resting pointer stays.
    opts.hooks = { ...opts.hooks, ready: [...(opts.hooks?.ready ?? []), restoreRestingCursor] };
    if (yTicks && opts.axes?.[1]) {
      // Labels never touch: where the pane is too short for every one, every other (or third...) is dropped, the first kept.
      const kept = (u: uPlot): number[] => {
        const px = (v: number): number => u.valToPos(v, "y", false);
        const out: number[] = [];
        for (const v of [...yTicks.at].sort((a, b) => b - a)) if (!out.length || Math.abs(px(v) - px(out[out.length - 1])) >= TICK_GAP) out.push(v);
        return out;
      };
      opts.axes[1].splits = (u) => kept(u);
      opts.axes[1].values = (_u, splits) => splits.map((v) => yTicks.text[yTicks.at.indexOf(v as number)] ?? "");
    }
    if (y2Range && opts.scales?.y2) opts.scales.y2 = { ...opts.scales.y2, range: () => [y2Range[0], y2Range[1]] };
    if (rightPad !== undefined) opts.padding = [opts.padding?.[0] ?? null, rightPad, opts.padding?.[2] ?? null, opts.padding?.[3] ?? null] as typeof opts.padding;
    if (xRange && opts.scales?.x) opts.scales.x = { ...opts.scales.x, range: () => [xRange[0], xRange[1]] };
    if (yRange && opts.scales?.y) opts.scales.y = { ...opts.scales.y, range: () => [yRange[0], yRange[1]] };
    if (link) {
      opts.cursor = { ...opts.cursor, sync: { key: link.key } };
      opts.hooks = { ...opts.hooks, setScale: [...(opts.hooks?.setScale ?? []), link.onScale] };
    }
    const plot = mountUPlot(opts, payload.data, host);
    link?.group.add(plot);
    const ro = observeResize(host, () => plot.setSize({ width: host.clientWidth || width, height }));
    return () => {
      ro();
      link?.group.delete(plot);
      plot.destroy();
    };
  }, [payload, label, height, yLog, xLog, refLines, link, compact, looks, bands, yTicks, yRange, xRange, yAxisSize, rightPad, bareX, xUnitOnTicks, edgeLabels, y2Title, y2Range, yAxisLabel, onFrame, shades, onPickX, errorBars, theme, accent]);

  return <div ref={hostRef} role="img" aria-label={label} style={{ width: "100%", height }} />;
}
