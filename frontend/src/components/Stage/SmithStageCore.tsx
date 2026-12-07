// The Smith render core: the Canvas2D host + paint effect, driven entirely by props (zero store reads), so the focused stage
// (`PolarStage`) and a background window (`windows/BackgroundAltModes`) draw the same. The picture is `smithDraw.ts`, its model
// `lib/smithModel.ts` (the export reads the same). The cursor reads the nearest drawn point: its Z, Gamma and SWR, of its true
// worksheet row. A double-click on the trace opens its look, anywhere else the Smith options.

import { useEffect, useMemo, useRef, useState } from "react";

import { observeResizePaint } from "../../lib/frameCoalesce";
import type { RowRange } from "../../lib/rowRange";
import { smithModel, smithReadout } from "../../lib/smithModel";
import type { Dataset } from "../../lib/types";
import type { Accent, Theme } from "../../store/useApp";
import type { PolarCurveStyle } from "./PolarStageCore";
import { drawSmith, smithPixel, type SmithLayout } from "./smithDraw";

export interface SmithStageCoreProps {
  dataset: Dataset | null;
  yKeys: number[] | null;
  seriesStyles: Record<number, PolarCurveStyle>;
  seriesLabels: Record<number, string>;
  showGrid: boolean;
  /** The plot's legend switch (`PlotView.showLegend`); absent = on. */
  showLegend?: boolean;
  /** `PlotView.chart`, as saved: validated where it is read (`lib/smithOptions`). */
  chart?: unknown;
  title: string;
  rowRange?: RowRange | null;
  onOpenOptions?: () => void;
  onOpenCurve?: (channel: number) => void;
  theme: Theme;
  accent: Accent;
}

const PICK_PX = 10;

export default function SmithStageCore({ dataset, yKeys, seriesStyles, seriesLabels, showGrid, showLegend, chart, title, rowRange, onOpenOptions, onOpenCurve, theme, accent }: SmithStageCoreProps) {
  const hostRef = useRef<HTMLDivElement>(null);
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const layout = useRef<SmithLayout | null>(null);
  const [hover, setHover] = useState<number | null>(null);
  const { from, to } = rowRange ?? {}; // by value: a window's view is a fresh object
  const model = useMemo(() => smithModel(dataset, yKeys, seriesLabels, chart, from === undefined ? null : { from, to: to! }), [dataset, yKeys, seriesLabels, chart, from, to]);
  const style = seriesStyles[model.cols[0]];
  const readout = hover !== null && model.points[hover] ? smithReadout(model, model.points[hover]) : "";

  useEffect(() => {
    const host = hostRef.current, canvas = canvasRef.current;
    if (!host || !canvas) return;
    const paint = () => { layout.current = drawSmith(canvas, host, model, style, { showGrid, title, hover, readout, showLegend }); };
    paint();
    return observeResizePaint(host, paint);
  }, [model, style, showGrid, showLegend, title, hover, readout, theme, accent]);

  /** The drawn point nearest the pointer within `PICK_PX`, or null. */
  const nearest = (e: React.MouseEvent): number | null => {
    const host = hostRef.current, lay = layout.current;
    if (!host || !lay || model.refusal) return null;
    const box = host.getBoundingClientRect();
    const x = e.clientX - box.left, y = e.clientY - box.top;
    let best: number | null = null, bd = PICK_PX;
    model.points.forEach((p, k) => {
      if (!p.gamma) return;
      const [px, py] = smithPixel(lay, p.gamma);
      const d = Math.hypot(px - x, py - y);
      if (d <= bd) { bd = d; best = k; }
    });
    return best;
  };

  const onDoubleClick = (e: React.MouseEvent) => {
    if (nearest(e) !== null) onOpenCurve?.(model.cols[0]);
    else onOpenOptions?.();
  };

  return (
    <div ref={hostRef} style={{ position: "absolute", inset: 8 }} onDoubleClick={onDoubleClick} onMouseMove={(e) => setHover(nearest(e))} onMouseLeave={() => setHover(null)}>
      <canvas ref={canvasRef} style={{ width: "100%", height: "100%", display: "block" }} />
    </div>
  );
}
