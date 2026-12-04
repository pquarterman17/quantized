// The radar render core: the Canvas2D host + paint effect, driven entirely by props (zero store reads), so the focused stage
// (`PolarStage`, fed from the live fields) and a background window (`windows/BackgroundAltModes`, fed from the window's own
// `PlotView`) draw the same. The picture itself is `radarDraw.ts`; its model is `lib/radarModel.ts` (the export reads the same).
// A double-click on a polygon opens that curve's popup; anywhere else on the chart, the radar options.

import { useEffect, useMemo, useRef } from "react";

import { observeResizePaint } from "../../lib/frameCoalesce";
import { radarModel } from "../../lib/radarModel";
import type { RowRange } from "../../lib/rowRange";
import type { Dataset } from "../../lib/types";
import type { Accent, Theme } from "../../store/useApp";
import { drawRadar, radarPoint, type RadarCurveStyle, type RadarLayout } from "./radarDraw";

export interface RadarStageCoreProps {
  dataset: Dataset | null;
  yKeys: number[] | null;
  seriesStyles: Record<number, RadarCurveStyle>;
  seriesLabels: Record<number, string>;
  showGrid: boolean;
  /** The plot's legend switch (`PlotView.showLegend`); absent = on. */
  showLegend?: boolean;
  /** `PlotView.chart`, as saved: validated where it is read (`lib/radarOptions`). */
  chart?: unknown;
  title: string;
  rowRange?: RowRange | null;
  onOpenOptions?: () => void;
  onOpenCurve?: (channel: number) => void;
  /** Rebuild triggers only: the painter reads design tokens at paint time. */
  theme: Theme;
  accent: Accent;
}

/** How close (px) a double-click must be to a polygon's edge to pick that curve. */
const PICK_PX = 8;

const distToSegment = (px: number, py: number, a: [number, number], b: [number, number]): number => {
  const dx = b[0] - a[0], dy = b[1] - a[1];
  const len2 = dx * dx + dy * dy;
  const t = len2 === 0 ? 0 : Math.max(0, Math.min(1, ((px - a[0]) * dx + (py - a[1]) * dy) / len2));
  return Math.hypot(px - (a[0] + t * dx), py - (a[1] + t * dy));
};

export default function RadarStageCore({ dataset, yKeys, seriesStyles, seriesLabels, showGrid, showLegend, chart, title, rowRange, onOpenOptions, onOpenCurve, theme, accent }: RadarStageCoreProps) {
  const hostRef = useRef<HTMLDivElement>(null);
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const layout = useRef<RadarLayout | null>(null);
  const { from, to } = rowRange ?? {}; // by value: a window's view is a fresh object
  const model = useMemo(
    () => radarModel(dataset, yKeys, seriesLabels, chart, from === undefined ? null : { from, to: to! }),
    [dataset, yKeys, seriesLabels, chart, from, to],
  );

  useEffect(() => {
    const host = hostRef.current, canvas = canvasRef.current;
    if (!host || !canvas) return;
    const paint = () => { layout.current = drawRadar(canvas, host, model, seriesStyles, { showGrid, title, showLegend }); };
    paint();
    return observeResizePaint(host, paint);
  }, [model, seriesStyles, showGrid, showLegend, title, theme, accent]);

  const onDoubleClick = (e: React.MouseEvent) => {
    const host = hostRef.current, lay = layout.current;
    if (!host) return;
    if (lay && !model.refusal && onOpenCurve) {
      const box = host.getBoundingClientRect();
      const x = e.clientX - box.left, y = e.clientY - box.top;
      let best: { channel: number; d: number } | null = null;
      for (const c of model.curves) {
        const pts = c.places.map((p, k) => (p === null ? null : radarPoint(model, lay, k, p)));
        for (let k = 0; k < pts.length; k++) {
          const a = pts[k], b = pts[(k + 1) % pts.length];
          const d = a && b ? distToSegment(x, y, a, b) : a ? Math.hypot(x - a[0], y - a[1]) : Infinity;
          if (d <= PICK_PX && (!best || d < best.d)) best = { channel: c.channel, d };
        }
      }
      if (best) return onOpenCurve(best.channel);
    }
    onOpenOptions?.();
  };

  return (
    <div ref={hostRef} style={{ position: "absolute", inset: 8 }} onDoubleClick={onDoubleClick}>
      <canvas ref={canvasRef} style={{ width: "100%", height: "100%", display: "block" }} />
    </div>
  );
}
