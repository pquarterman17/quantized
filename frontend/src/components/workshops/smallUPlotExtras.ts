// Extras of SmallUPlot, kept apart so the component stays small: a label at the end of a curve in its own colour, and the
// plot area's frame (where its pixels are and what range they show) for a strip drawn under it on the same axis.

import uPlot from "uplot";

import { plotRatio } from "../../lib/plotRatio";
import { seriesColor } from "../../lib/seriesStyleCycle";

/** A name drawn in the margin right of the plot area, level with where its curve ends: in the curve's colour, never over the
 *  data or the gridlines. */
export interface EdgeLabel {
  text: string;
  /** Palette position (the colour of the curve and its chip). */
  index: number;
  /** The payload series (0-based, as in `payload.series`) whose last drawn point the label sits level with. */
  series: number;
  bold?: boolean;
}

/** The plot area in CSS px of the plot's own box, and the x range it shows. A strip that uses `left`, `width`, `min` and `max`
 *  lines up with the axis to the pixel at any width and zoom. */
export interface PlotFrame {
  left: number;
  width: number;
  /** Px between the plot area and the plot's right edge, so a plot under it can take the same area. */
  right?: number;
  top: number;
  height: number;
  min: number;
  max: number;
  /** The left (`y`) and right (`y2`) axes' ranges, for a handle laid over the plot (the SLD profile's). */
  y?: readonly [number, number];
  y2?: readonly [number, number];
}

/** A depth range (the selected layer) to shade softly behind the curves. */
export interface Shade {
  from: number;
  to: number;
}

/** The hook that shades ranges of the x axis behind the data (drawClear runs before the series). */
export function drawShades(shades: readonly Shade[]): (u: uPlot) => void {
  return (u) => {
    const ctx = u.ctx;
    ctx.save();
    ctx.fillStyle = getComputedStyle(u.root).getPropertyValue("--accent").trim() || "#7450cf";
    ctx.globalAlpha = 0.14;
    for (const s of shades) {
      const a = Math.max(u.bbox.left, u.valToPos(Math.max(s.from, u.scales.x.min ?? s.from), "x", true));
      const b = Math.min(u.bbox.left + u.bbox.width, u.valToPos(Math.min(s.to, u.scales.x.max ?? s.to), "x", true));
      if (b > a) ctx.fillRect(a, u.bbox.top, b - a, u.bbox.height);
    }
    ctx.restore();
  };
}

const GAP = 13;
const MARGIN = 6;
const FONT_PX = 11;

/** The width of the right margin a set of labels needs, in CSS px. */
export function labelMargin(labels: readonly EdgeLabel[]): number {
  const longest = labels.reduce((m, l) => Math.max(m, Math.min(l.text.length, 18)), 0);
  return longest ? Math.min(124, Math.round(longest * 6.4) + MARGIN + 6) : 0;
}

function fit(ctx: CanvasRenderingContext2D, text: string, maxPx: number): string {
  if (ctx.measureText(text).width <= maxPx) return text;
  let t = text;
  while (t.length > 1 && ctx.measureText(`${t}…`).width > maxPx) t = t.slice(0, -1);
  return `${t}…`;
}

/** The draw hook that writes the labels. Pushes labels apart so no two collide, keeps them inside the plot's height. */
export function drawEdgeLabels(labels: readonly EdgeLabel[]): (u: uPlot) => void {
  return (u) => {
    const ctx = u.ctx;
    const dpr = plotRatio(u);
    const x = u.data[0] as ArrayLike<number | null>;
    const lo = u.scales.x.min ?? -Infinity;
    const hi = u.scales.x.max ?? Infinity;
    const placed: { l: EdgeLabel; y: number }[] = [];
    for (const l of labels) {
      const ys = u.data[l.series + 1] as ArrayLike<number | null> | undefined;
      if (!ys) continue;
      const scale = u.series[l.series + 1]?.scale ?? "y";
      let i = x.length - 1;
      while (i >= 0 && (ys[i] == null || x[i] == null || (x[i] as number) > hi || (x[i] as number) < lo || (scale !== "x" && (u.scales[scale]?.distr as number | undefined) === 3 && (ys[i] as number) <= 0))) i--;
      if (i < 0) continue;
      placed.push({ l, y: u.valToPos(ys[i] as number, scale, true) });
    }
    placed.sort((a, b) => a.y - b.y);
    const top = u.bbox.top + (FONT_PX / 2) * dpr;
    const bottom = u.bbox.top + u.bbox.height - (FONT_PX / 2) * dpr;
    let prev = -Infinity;
    for (const p of placed) {
      p.y = Math.min(Math.max(p.y, top), bottom);
      p.y = Math.max(p.y, prev + GAP * dpr);
      prev = p.y;
    }
    // Pushed past the bottom: walk back up so the last fits and the rest sit above it.
    let next = Infinity;
    for (let k = placed.length - 1; k >= 0; k--) {
      placed[k].y = Math.min(placed[k].y, next - GAP * dpr, bottom);
      next = placed[k].y;
    }
    ctx.save();
    ctx.textBaseline = "middle";
    ctx.textAlign = "left";
    const family = getComputedStyle(u.root).fontFamily || "sans-serif";
    const room = (u.width - (u.bbox.left + u.bbox.width) / dpr - MARGIN) * dpr;
    for (const p of placed) {
      ctx.font = `${p.l.bold ? "600 " : ""}${FONT_PX * dpr}px ${family}`;
      ctx.fillStyle = seriesColor(p.l.index);
      ctx.fillText(fit(ctx, p.l.text, room), u.bbox.left + u.bbox.width + MARGIN * dpr, p.y);
    }
    ctx.restore();
  };
}

/** The draw hook that reports the plot's frame (every redraw: a resize, a zoom, a pan), only when it changed. */
export function reportFrame(report: (f: PlotFrame) => void): (u: uPlot) => void {
  let last = "";
  return (u) => {
    const dpr = plotRatio(u);
    const range = (k: string): readonly [number, number] | undefined => {
      const sc = u.scales[k];
      return sc && sc.min != null && sc.max != null ? [sc.min, sc.max] : undefined;
    };
    const f: PlotFrame = { left: u.bbox.left / dpr, width: u.bbox.width / dpr, right: u.width - (u.bbox.left + u.bbox.width) / dpr, top: u.bbox.top / dpr, height: u.bbox.height / dpr, min: u.scales.x.min ?? 0, max: u.scales.x.max ?? 1, ...(range("y") ? { y: range("y") } : {}), ...(range("y2") ? { y2: range("y2") } : {}) };
    const key = JSON.stringify(f);
    if (key === last) return;
    last = key;
    report(f);
  };
}
