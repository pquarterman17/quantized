// The statistics render core (MULTI_PLOT_PLAN item 15): the Canvas2D host +
// paint effect over an already-computed `StatDrawData`, driven entirely by
// props — ZERO store reads — so the same renderer serves both the focused
// `StatStage` (whose thin store wrapper owns the mode/column toolbar) and a
// background window fed from its own `PlotView` snapshot
// (`windows/BackgroundAltModes.tsx`). All the actual drawing stays in
// `statRender.ts` (pure); this component only owns the canvas lifecycle.
//
// `onSlotClick` (P2.6 box 4, focused stage only): a click on the plot is
// mapped to the drawn category slot under it (`statRenderSelection.
// slotIndexAt`, in the same CSS-pixel frame `draw` lays out in).

import { readLegendLook, type LegendLook } from "../../lib/legendLookRead";
import { useEffect, useRef, useState, type MouseEvent } from "react";

import { observeResizePaint } from "../../lib/frameCoalesce";
import type { Annotation, AxisLabelStyle, Shape } from "../../lib/types";
import type { Accent, Theme } from "../../store/useApp";
import { draw, plotRect, type StatDrawData, type StatPainted } from "./statRender";
import StatNoteLayer from "./StatNoteLayer";
import { axisAtPoint } from "./statAxisHit";
import { paintWithLegendFont } from "./statLegendFont";
import { textSizes } from "../../lib/niceTicks";
import { barSeriesAt } from "./statBarHit";
import { boxLabelAt } from "./statBoxHit";
import { sigMarkHit } from "./statSigHit";
import { useHandBracketTool } from "./useHandBracketTool";
import { lookTargetAt, type LookTarget } from "./statLookHit";
import { clickedSlotAt } from "./statRenderSelection";
import { useFigureFontEpoch } from "../../lib/figureFont";
import { drawnTextAt, type DrawnText } from "./statTitleHit";

export interface StatStageCanvasProps {
  data: StatDrawData | null;
  /** Rebuild triggers only: `statRender.draw` reads design tokens at paint
   *  time, so a theme/accent switch needs a repaint (PolarStageCore's — and
   *  originally StatStage's — exact pattern). */
  theme: Theme;
  accent: Accent;
  /** How many category slots `data` draws (0 = not clickable). */
  slotCount?: number;
  onSlotClick?: (slot: number, e: MouseEvent) => void;
  /** A double-click on an axis' band (`statAxisHit`): the focused stage opens the Axis popup. Absent = not editable here. */
  /** `numberTick`: the point is on the axis' numbers (not on a text drawn in the band). */
  onAxis?: (axis: "x" | "y" | "y2", numberTick: boolean) => void;
  /** A double-click on a bar of a bar chart: the series' name (wave 50: opens that series' look dialog). */
  onBarDoubleClick?: (series: string) => void;
  /** Plan item 53: a double-click on a box of a flat box plot (the label of the box). */
  onBoxDoubleClick?: (label: string) => void;
  /** A double-click on a violin, a strip group or a paired plot: the look popup to open. */
  onLookDoubleClick?: (target: LookTarget) => void;
  /** A double-click on a significance bracket, star or letter (plan item 53): its look popup. */
  onSigDoubleClick?: (handId?: string) => void;
  /** A facet panel's legend font (`PlotView.legendFont`); absent = the painters' own. */
  legendFont?: AxisLabelStyle;
  /** A double-click (without Alt) on an axis title or a group-axis tick label: type it in place. `box` is where it is drawn, client px. */
  onText?: (t: DrawnText) => void;
  /** The plot's notes and drawn shapes are drawn and editable over it (the focused stage's flat plot). */
  notes?: boolean | { annotations: readonly Annotation[]; shapes: readonly Shape[] };
  /** The legend box look (`PlotView.legendLook`), read when used. */
  legendLook?: LegendLook;
}

export default function StatStageCanvas({ data, theme, accent, slotCount = 0, onSlotClick, onBarDoubleClick, onBoxDoubleClick, onLookDoubleClick, onSigDoubleClick, legendFont, legendLook, onAxis, onText, notes }: StatStageCanvasProps) {
  const hostRef = useRef<HTMLDivElement>(null);
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const [painted, setPainted] = useState<StatPainted | null>(null);
  const touchedAt = useRef(0); // a click that ended on a note or shape is not a slot pick
  const look = readLegendLook(legendLook); // the legend box look: text family and colour, the key's frame and background
  const hand = useHandBracketTool({ hostRef, data, painted, enabled: !!notes && typeof notes !== "object" && !!onSigDoubleClick, onTouched: () => { touchedAt.current = performance.now(); } });
  const lookKey = JSON.stringify(look ?? null); // compared by value: a rebuilt but equal look repaints nothing

  const fontEpoch = useFigureFontEpoch(); // repaint once when the figure face arrives
  useEffect(() => {
    const host = hostRef.current;
    const canvas = canvasRef.current;
    if (!host || !canvas) return;
    const paint = () => {
      const p = paintWithLegendFont(legendFont, () => draw(canvas, host, data), textSizes(host.clientWidth || 600).legend, look);
      if (notes) setPainted(p ?? null);
    };
    paint();
    return observeResizePaint(host, paint);
    // theme/accent so the plot recolors from fresh design tokens (PolarStage's pattern).
      // eslint-disable-next-line react-hooks/exhaustive-deps -- `look` is read through lookKey
  }, [data, theme, accent, legendFont, lookKey, notes, fontEpoch]);

  function onClick(e: MouseEvent<HTMLDivElement>) {
    const host = hostRef.current;
    if (!host || !onSlotClick || slotCount <= 0 || !data || performance.now() - touchedAt.current < 400) return;
    const box = host.getBoundingClientRect();
    // P2.6 review finding 10: only a click on the slot's own drawn content
    // (its box/violin/bar body, whisker span, or tick label) selects — a
    // click on blank background between/around the glyphs does nothing.
    const i = clickedSlotAt(
      data,
      host.clientWidth || 600,
      host.clientHeight || 400,
      e.clientX - box.left,
      e.clientY - box.top,
      slotCount,
    );
    if (i !== null) onSlotClick(i, e);
  }

  function onDoubleClick(e: MouseEvent<HTMLDivElement>) {
    const host = hostRef.current;
    if (!host || !data || (!onAxis && !onText && !onBarDoubleClick && !onBoxDoubleClick && !onLookDoubleClick && !onSigDoubleClick) || performance.now() - touchedAt.current < 700) return;
    const [w, h] = [host.clientWidth || 600, host.clientHeight || 400];
    const box = host.getBoundingClientRect();
    const [x, y] = [e.clientX - box.left, e.clientY - box.top];
    const sig = onSigDoubleClick ? sigMarkHit(data, w, h, x, y) : null;
    if (sig) return onSigDoubleClick?.(sig.hand); // the marks stand over the groups: they win; a bracket placed by hand opens its own popup
    const series = onBarDoubleClick ? barSeriesAt(data, w, h, x, y) : null;
    if (series !== null) return onBarDoubleClick?.(series); // a bar first, then the axis bands
    const boxed = onBoxDoubleClick ? boxLabelAt(data, w, h, x, y) : null;
    if (boxed !== null) return onBoxDoubleClick?.(boxed); // a box likewise
    const target = onLookDoubleClick ? lookTargetAt(data, w, h, x, y) : null;
    if (target) return onLookDoubleClick?.(target); // a violin, strip or paired plot likewise
    const canvas = canvasRef.current;
    const text = onText && canvas && !e.altKey ? drawnTextAt(canvas, e.clientX - canvas.getBoundingClientRect().left, e.clientY - canvas.getBoundingClientRect().top) : null;
    if (text) { // a title or a tick label: typed in place (Alt+double-click: the Axis popup)
      const c = canvas!.getBoundingClientRect();
      return onText?.({ ...text, box: { ...text.box, left: text.box.left + c.left, top: text.box.top + c.top } });
    }
    const axis = onAxis ? axisAtPoint(plotRect(w, h, data), w, h, x, y, (data.mode === "box" || data.mode === "violin") && !!data.right) : null;
    if (axis) onAxis?.(axis, !canvas || !drawnTextAt(canvas, e.clientX - canvas.getBoundingClientRect().left, e.clientY - canvas.getBoundingClientRect().top)); // not on a drawn text: the numbers
  }

  return (
    <div
      ref={hostRef}
      style={{ position: "absolute", inset: 8 }}
      data-axis-edit={onAxis ? "" : undefined}
      data-testid={onSlotClick ? "stat-canvas-host" : undefined}
      onClick={onSlotClick ? onClick : undefined}
      onDoubleClick={onAxis || onText || onBarDoubleClick || onBoxDoubleClick || onLookDoubleClick || onSigDoubleClick ? onDoubleClick : undefined}
    >
      <canvas ref={canvasRef} style={{ width: "100%", height: "100%", display: "block" }} />
      {notes && <StatNoteLayer fixed={typeof notes === "object" ? notes : undefined} hostRef={hostRef} data={data} painted={painted} theme={theme} onObjectTouched={() => { touchedAt.current = performance.now(); }} extraMenuItems={hand.extraItems} />}
      {hand.overlay}
    </div>
  );
}
