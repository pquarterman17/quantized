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
import { buildOpts } from "../../lib/uplotOpts";
import { translucent } from "../../lib/uplotFill";
import { LINEAR_PATHS, POINTS_PATHS } from "../../lib/uplotPaths";
import { useApp } from "../../store/useApp";

/** How one series is drawn: `index` is its palette position (the colour a header chip shows).
 *  `edge` draws nothing itself: it only bounds a band. Index-aligned with `payload.series`. */
export interface SeriesLook {
  index: number;
  edge?: boolean;
  /** A dashed line (the second stack of a mixture). */
  dash?: boolean;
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
  /** A fixed Y range (data units); default autoranges. */
  yRange?: readonly [number, number];
}

/** Compact axis bands (px): the x tick row and an axis title. `buildOpts`
 *  reserves at least 50 + 30 px below the plot for the main graph's fonts,
 *  which left a 110 px residual plot under 20 px of data area — a flat line of
 *  markers with one tick. */
const COMPACT = { fontSize: 10, xTicks: 28, title: 18, titleLine: 13, marker: 4 } as const;

export default function SmallUPlot({ payload, label, height, yLog = false, xLog = false, refLines, link, compact = false, looks, bands, yTicks, yRange }: PlotProps) {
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
      showGrid: true,
      tool: "zoom",
      onReadout: () => {},
      refLines,
      linearPaths: LINEAR_PATHS,
      pointsPaths: POINTS_PATHS,
      // A title is wrapped to the room it really has: the plot less the compact bands.
      ...(compact ? { fontSize: COMPACT.fontSize, titleRooms: [width - 70, height - COMPACT.xTicks - COMPACT.title - 10] as const } : {}),
    });
    if (compact) {
      opts.axes?.forEach((a, i) => {
        const moreLines = (a as { _qzLines?: string[] })._qzLines?.length ?? 0; // a wrapped title's other lines (lib/axisTitleFit)
        a.labelSize = COMPACT.title + moreLines * COMPACT.titleLine;
        if (i === 0) a.size = COMPACT.xTicks;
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
      const colour = seriesColor(look.index);
      if (look.edge) {
        sr.stroke = "transparent";
        sr.width = 0;
        sr.points = { show: false };
        sr.fill = undefined;
        return;
      }
      sr.stroke = colour;
      if (look.dash) sr.dash = [6, 4];
      if (sr.points?.show !== false) sr.points = { ...sr.points, stroke: colour, fill: colour };
    });
    if (bands?.length) {
      opts.bands = [
        ...(opts.bands ?? []),
        ...bands.map((b) => ({ series: [b.hi + 1, b.lo + 1] as [number, number], fill: translucent(seriesColor(b.index), b.alphaPct) })),
      ];
    }
    if (yTicks && opts.axes?.[1]) {
      opts.axes[1].splits = () => [...yTicks.at];
      opts.axes[1].values = () => [...yTicks.text];
    }
    if (yRange && opts.scales?.y) opts.scales.y = { ...opts.scales.y, range: () => [yRange[0], yRange[1]] };
    if (link) {
      opts.cursor = { ...opts.cursor, sync: { key: link.key } };
      opts.hooks = { ...opts.hooks, setScale: [...(opts.hooks?.setScale ?? []), link.onScale] };
    }
    const plot = new uPlot(opts, payload.data, host);
    link?.group.add(plot);
    const ro = typeof ResizeObserver === "undefined" ? null : new ResizeObserver(() => plot.setSize({ width: host.clientWidth || width, height }));
    ro?.observe(host);
    return () => {
      ro?.disconnect();
      link?.group.delete(plot);
      plot.destroy();
    };
  }, [payload, label, height, yLog, xLog, refLines, link, compact, looks, bands, yTicks, yRange, theme, accent]);

  return <div ref={hostRef} role="img" aria-label={label} style={{ width: "100%", height }} />;
}
