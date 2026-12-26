// The polar render core (MULTI_PLOT_PLAN item 15): the Canvas2D host + paint
// effect + the pure draw routine, driven entirely by props — ZERO store
// reads — so the same renderer serves both the focused `PolarStage` (fed
// from the live singleton fields by its thin store wrapper) and a background
// window (fed from the window's OWN `PlotView` snapshot — see
// `windows/BackgroundAltModes.tsx`). The item-1 usePlotPayload/PlotViewport
// decomposition precedent, applied to the polar mode.
//
// Row state follows the same analysisData contract as fits/statistics: manual
// exclusions and Data Filter failures are omitted. The publication path uses
// the same helper (`lib/polarFigureSpec.ts`) so screen and export cannot drift.

import { useEffect, useMemo, useRef } from "react";

import { observeResizePaint } from "../../lib/frameCoalesce";
import { dashOf } from "../../lib/dashList";
import { polarChannels, polarLineWidth, polarRadialRange, polarToXY } from "../../lib/polar";
import { angleLabel, polarCaption, radiusPlace, resolvePolar, screenAngle, type PolarGeometry } from "../../lib/polarOptions";
import { drawPolarMarker } from "../../lib/polarMarks";
import type { LineStyle, MarkerShape } from "../../lib/seriesStyleTypes";
import { polarView } from "../../lib/polarRows";
import type { RowRange } from "../../lib/rowRange";
import type { Dataset, DataStruct } from "../../lib/types";
import { seriesColor } from "../../lib/uplotOpts";
import { figureFont, textSizes } from "../../lib/niceTicks";
import { laidTitle, textPlan, titleSpot, type PolarText } from "../../lib/polarText";
import type { Word } from "../../lib/plotWords";
import { aboveRoom, legendRoom, publishFrame, seatPolarAbove, settlePolar, watchLegend } from "./polarLegendRoom";
import type { Accent, Theme } from "../../store/useApp";
import { pxRatioOf } from "../../lib/ownDocument";

/** What a polar curve takes from its Series style: colour, width, dash and symbols. */
export interface PolarCurveStyle {
  color?: string;
  width?: number;
  line?: LineStyle;
  dash?: number[] | "origin";
  marker?: boolean;
  markerShape?: MarkerShape;
  markerSize?: number;
}

export interface PolarStageCoreProps {
  dataset: Dataset | null;
  yKeys: number[] | null;
  seriesStyles: Record<number, PolarCurveStyle>;
  showGrid: boolean;
  /** `PlotView.polar`, as saved: validated where it is read (`lib/polarOptions`). */
  options?: unknown;
  /** A double-click on the angle ring or on the radius opens the popup there. */
  onOpenOptions?: (part: "angle" | "radius") => void;
  /** The plot's row window: only these worksheet rows are drawn. One that does not fit the sheet is not applied (every
   *  row draws; the chip says so). */
  rowRange?: RowRange | null;
  /** The plot title and the caption's look (`PlotView.plotTitle`, `titleFont`, the X title's style); absent = no title, the plain caption. */
  text?: PolarText;
  /** Rebuild triggers only: `draw` reads design tokens (`--text`,
   *  `--series-*`) at paint time, so a theme/accent switch needs a repaint
   *  even though neither value is a literal draw argument (the PlotViewport
   *  theme/accent prop doc's exact reasoning). */
  theme: Theme;
  accent: Accent;
}

function cssVar(name: string, fallback: string): string {
  if (typeof getComputedStyle !== "function") return fallback;
  return getComputedStyle(document.documentElement).getPropertyValue(name).trim() || fallback;
}

function fmt(v: number): string {
  if (!Number.isFinite(v)) return "—";
  const a = Math.abs(v);
  if (a !== 0 && (a < 1e-3 || a >= 1e5)) return v.toExponential(2);
  return Number(v.toPrecision(4)).toString();
}

export default function PolarStageCore({
  dataset,
  yKeys,
  seriesStyles,
  showGrid,
  options,
  onOpenOptions,
  rowRange,
  text,
  theme,
  accent,
}: PolarStageCoreProps) {
  const hostRef = useRef<HTMLDivElement>(null);
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const { from, to } = rowRange ?? {}; // by value: a window's view is a fresh object
  const { data, filled } = useMemo(() => polarView(dataset, from === undefined ? null : { from, to: to! }), [dataset, from, to]);

  useEffect(() => {
    const host = hostRef.current;
    const canvas = canvasRef.current;
    if (!host || !canvas) return;
    const paint = () => draw(canvas, host, data, filled, yKeys, seriesStyles, showGrid, options, text);
    paint();
    const stopResize = observeResizePaint(host, paint);
    // The legend beside the circle (an auto legend) takes room on the right: repaint when it comes, goes or changes size.
    const stopLegend = watchLegend(host, () => host.clientWidth || 600, paint, () => settlePolar(host));
    return () => { stopResize(); stopLegend(); };
  }, [data, filled, yKeys, seriesStyles, showGrid, options, text, theme, accent]);

  // Where the double-click landed: on the ring and its angle labels (the angle's popup) or inside the circle (the radius's).
  const onDoubleClick = (e: React.MouseEvent) => {
    const host = hostRef.current;
    if (!host || !onOpenOptions) return;
    const box = host.getBoundingClientRect();
    const W = host.clientWidth || box.width, H = host.clientHeight || box.height;
    const { cx, cy, radius } = polarLayout(W, H, legendRoom(host, W), laidTitle(canvasRef.current?.getContext("2d") ?? null, text, textSizes(W).title, W, H).band + aboveRoom(host));
    const d = Math.hypot(e.clientX - box.left - cx, e.clientY - box.top - cy);
    if (d <= radius - 6) onOpenOptions("radius");
    else if (d <= radius + textSizes(W).tick * 3 + 16) onOpenOptions("angle");
  };

  return (
    <div ref={hostRef} style={{ position: "absolute", inset: 8 }} onDoubleClick={onDoubleClick}>
      <canvas ref={canvasRef} style={{ width: "100%", height: "100%", display: "block" }} />
    </div>
  );
}

/** The floating polar toolbar's height over the stage's top edge: the circle (and its 90° label) starts below it. */
const POLAR_TOOLBAR = 44;

/** Where the circle stands in a `W` x `H` canvas, with room round it for the angle labels and, under the bottom one, the caption. */
export function polarLayout(W: number, H: number, room = 0, titleBand = 0): { cx: number; cy: number; radius: number } {
  const t = textSizes(W);
  const padX = Math.round(2.4 * t.tick + 12), padTop = t.tick + 12 + POLAR_TOOLBAR + titleBand, // `titleBand`: the plot title's line, under the toolbar
   padBottom = t.tick + 12 + t.title + 12;
  const w = W - room; // `room`: the width an auto legend beside the circle takes (`polarLegendRoom`)
  return { cx: w / 2, cy: padTop + (H - padTop - padBottom) / 2, radius: Math.max(10, Math.min(w / 2 - padX, (H - padTop - padBottom) / 2)) };
}

function draw(
  canvas: HTMLCanvasElement,
  host: HTMLElement,
  data: DataStruct | null,
  filled: ReadonlyMap<number, ReadonlySet<number>>,
  yKeys: number[] | null,
  seriesStyles: Record<number, PolarCurveStyle>,
  showGrid: boolean,
  options: unknown,
  text?: PolarText,
) {
  const ctx = canvas.getContext("2d");
  if (!ctx) return; // jsdom / headless
  const W = host.clientWidth || 600;
  const H = host.clientHeight || 400;
  const dpr = pxRatioOf(canvas);
  canvas.width = Math.round(W * dpr);
  canvas.height = Math.round(H * dpr);
  ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
  ctx.clearRect(0, 0, W, H);
  if (!data) return;

  const ink = cssVar("--text", "#e6e6e6");
  const muted = cssVar("--text-dim", "#9aa");
  const t = textSizes(W);
  // Room round the circle for the angle labels (a label's own width at the sides, its height above and below) and, under
  // the bottom label, the caption: nothing is drawn over another text (item 52; the 270° label used to sit on the caption).
  const title = laidTitle(ctx, text, t.title, W, H), band = title.band;
  seatPolarAbove(host, (taken) => polarLayout(W, H, legendRoom(host, W), band + taken)); // above the circle, or inside it
  const { cx, cy, radius } = polarLayout(W, H, legendRoom(host, W), band + aboveRoom(host));
  publishFrame(host, cx, cy, radius, t.tick + 12); // the circle's square is the legend's frame
  const words: Word[] = []; // what is drawn, for the legend to stand clear of
  const word = (s: string, x: number, y: number) => { ctx.fillText(s, x, y); words.push([s, x, y, ctx.font, ctx.textAlign, ctx.textBaseline]); };
  const angle = data.time;
  const plotted = polarChannels(yKeys, data.labels.length);

  // The geometry (unit, direction, zero, radius range and rings): the export sends these same numbers (`polarWire`).
  const g = resolvePolar(options, polarRadialRange(data.values, plotted, filled));

  // Radial grid rings + value labels.
  ctx.strokeStyle = muted;
  ctx.fillStyle = muted;
  ctx.font = figureFont(t.tick);
  ctx.lineWidth = 1;
  for (const t of g.rTicks) {
    const rr = (radiusPlace(g, t) ?? 0) * radius;
    if (showGrid) {
      ctx.beginPath();
      ctx.arc(cx, cy, rr, 0, 2 * Math.PI);
      ctx.stroke();
    }
    if (g.labelAt !== null) ringLabel(ctx, g, fmt(t), cx, cy, rr, radius, word);
  }
  // Outer circle (always).
  ctx.beginPath();
  ctx.arc(cx, cy, radius, 0, 2 * Math.PI);
  ctx.stroke();

  // Angular spokes every step with the angle that stands there.
  ctx.fillStyle = muted;
  for (let k = 0; k * g.stepDeg < 360 - 1e-9; k++) {
    const deg = k * g.stepDeg;
    const screen = g.zero + g.sign * deg;
    const [ex, ey] = polarToXY(screen, 1, cx, cy, radius);
    if (showGrid) {
      ctx.beginPath();
      ctx.moveTo(cx, cy);
      ctx.lineTo(ex, ey);
      ctx.stroke();
    }
    const off = t.tick * (0.5 + 0.7 * Math.abs(Math.cos((screen * Math.PI) / 180))) + 8; // from the circle to the label's centre
    const [lx, ly] = polarToXY(screen, 1 + off / radius, cx, cy, radius);
    ctx.textAlign = "center";
    ctx.textBaseline = "middle";
    word(angleLabel(deg, g.radians), lx, ly);
  }

  // Series curves.
  plotted.forEach((ch, i) => {
    const style = seriesStyles[ch];
    const color = seriesColor(i, style);
    ctx.strokeStyle = color;
    ctx.lineWidth = polarLineWidth(style);
    const dash = dashOf(style, ctx.lineWidth);
    if (dash) ctx.setLineDash(dash);
    ctx.beginPath();
    let started = false;
    const spots: [number, number][] = [];
    const skip = filled.get(ch); // the rows filled between this element's own depths: the line joins the measured points across them
    for (let k = 0; k < angle.length; k++) {
      if (skip?.has(k)) continue;
      const place = radiusPlace(g, data.values[k]?.[ch]);
      if (!Number.isFinite(angle[k]) || place === null) {
        started = false;
        continue;
      }
      const [px, py] = polarToXY(screenAngle(g, angle[k]), place, cx, cy, radius);
      spots.push([px, py]);
      if (started) ctx.lineTo(px, py);
      else {
        ctx.moveTo(px, py);
        started = true;
      }
    }
    ctx.stroke();
    if (dash) ctx.setLineDash([]);
    if (style?.marker) {
      ctx.fillStyle = color;
      for (const [px, py] of spots) drawPolarMarker(ctx, style.markerShape, px, py, style.markerSize ?? 5);
    }
  });

  // Axis caption (angle = x column, radius = shared value scale).
  const cap = textPlan(text?.captionStyle, t.title, ink);
  ctx.fillStyle = cap.color;
  ctx.font = cap.font;
  ctx.textAlign = "center";
  ctx.textBaseline = "top";
  word(polarCaption(g.radians), cx, cy + radius + t.tick + 22);
  if (band > 0 && text) { // the plot title, in its own look, under the toolbar and above the circle
    const spot = titleSpot(text.titleFont, W), plan = textPlan({ ...text.titleFont, size: title.px }, t.title, ink);
    ctx.fillStyle = plan.color;
    ctx.font = plan.font;
    ctx.textAlign = spot.align;
    title.lines.forEach((l, i) => word(l, spot.x + spot.dx, POLAR_TOOLBAR + 6 + spot.dy + i * title.px * 1.25));
  }
  settlePolar(host, canvas, words);
}

/** One ring's value at the radius labels' ray (the top by default: the value of the outermost ring goes under its line, where
 *  above it it would stand on the 90° label). */
function ringLabel(ctx: CanvasRenderingContext2D, g: PolarGeometry, text: string, cx: number, cy: number, rr: number, radius: number, word: (s: string, x: number, y: number) => void) {
  const at = g.labelAt ?? 90;
  if (at === 90) {
    ctx.textAlign = "left";
    const outer = rr >= radius - 1;
    ctx.textBaseline = outer ? "top" : "bottom";
    word(text, cx + 4, outer ? cy - rr + 2 : cy - rr - 1);
    return;
  }
  const [x, y] = polarToXY(at, 1, cx, cy, 1); // the ray's direction
  const c = x - cx, s = cy - y;
  // The outermost ring's value stands INSIDE the circle (outside it would sit on the angle label of the spoke at that ray).
  const outer = rr >= radius - 1;
  const side = outer ? -1 : 1; // which side of the ring the text runs to, along the ray
  const sx = c >= 0 ? side : -side;
  ctx.textAlign = sx > 0 ? "left" : "right";
  ctx.textBaseline = (s >= 0) !== outer ? "bottom" : "top"; // the outer ring's text is on the inner side of the line, the others' on the outer
  word(text, cx + c * rr + sx * 4, cy - s * rr);
}
