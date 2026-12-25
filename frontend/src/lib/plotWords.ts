// The axis titles and factors a plot has drawn on its canvas, as boxes for a legend to stand clear of (lib/legendSettle; the tick numbers
// are lib/pageLabelNumbers'). Worked out from the live plot when asked, so drawing pays nothing for it.

import type uPlot from "uplot";

import { hasAutoFactor } from "./autoTickValues";
import { divideFont, divideLabelSpot, topAxisLift, type AxisSide } from "./axisDivideLabel";
import type { FrameRect } from "./panelLayout";
import { plotRatio } from "./plotRatio";

type Drawn = uPlot.Axis & { _show?: boolean; _lpos?: number; _qzFull?: string; _qzLines?: string[]; _qzDivided?: boolean };

/** The canvas CSS px boxes of `u`'s axis titles and ×10ⁿ factors. A title drawn in runs of its own (sub- and superscripts, a dragged
 *  one) is not on the axis as text: it is taken as long as its axis. */
export function plotWords(u: uPlot): FrameRect[] {
  const pr = plotRatio(u), { ctx } = u;
  if (!u.bbox || !ctx?.measureText) return [];
  const [left, top, width, height] = [u.bbox.left / pr, u.bbox.top / pr, u.bbox.width / pr, u.bbox.height / pr];
  const out: FrameRect[] = [];
  (u.axes as Drawn[]).forEach((a, i) => {
    if (a.show === false || a._show === false) return;
    const side: number = a.side ?? (i === 0 ? 2 : 3), low = side === 0 || side === 3;
    if (a.label != null && a._lpos !== undefined) {
      const font = divideFont(a.labelFont, pr), px = font.px / pr, lines = [String(a.label), ...(a._qzLines ?? [])];
      ctx.save();
      ctx.font = font.font;
      const along = side % 2 ? height : width;
      const long = lines[0]!.trim() ? Math.max(...lines.map((t) => ctx.measureText(t).width / pr)) : along;
      ctx.restore();
      const deep = px * (1 + 1.25 * (lines.length - 1)), base = a._lpos + (a.labelGap ?? 0) * (low ? -1 : 1), at = low ? base - deep : base;
      out.push(side % 2 ? { left: at, top: top + (height - long) / 2, width: deep, height: long } : { left: left + (width - long) / 2, top: at, width: long, height: deep });
    }
    if (hasAutoFactor(u, i) || a._qzDivided) {
      const f = divideFont(a.font, pr), spot = divideLabelSpot(side as AxisSide, u.bbox, pr, f.px, topAxisLift(u, pr)), wide = 2.4 * f.px;
      out.push({ left: (spot.align === "left" ? spot.x : spot.x - wide) / pr, top: (spot.baseline === "top" ? spot.y : spot.y - f.px) / pr, width: wide / pr, height: f.px / pr });
    }
  });
  return out;
}

/** A text a canvas drew: what, where (CSS px), and the font, alignment and baseline in force. */
export type Word = readonly [text: string, x: number, y: number, font: string, align: CanvasTextAlign, baseline: CanvasTextBaseline];
const noted = new WeakMap<HTMLCanvasElement, readonly Word[]>();
/** Remember the texts of a plot that is one canvas of its own (polar); they are measured only when asked for. */
export const noteWords = (canvas: HTMLCanvasElement, words: readonly Word[]): void => void noted.set(canvas, words);

function wordBoxes(ctx: CanvasRenderingContext2D, words: readonly Word[]): FrameRect[] {
  ctx.save();
  const out = words.map(([text, x, y, font, align, baseline]) => {
    ctx.font = font;
    const px = Number(/([\d.]+)px/.exec(font)?.[1] ?? 12), width = ctx.measureText?.(text)?.width ?? 0;
    const left = align === "center" ? x - width / 2 : align === "right" ? x - width : x;
    return { left, top: y - (baseline === "middle" ? px / 2 : baseline === "bottom" ? px : 0), width, height: px };
  });
  ctx.restore();
  return out;
}

/** The words of every plot under `root`, client px. */
export function wordsUnder(root: ParentNode): FrameRect[] {
  const at = (r: DOMRect, boxes: FrameRect[]) => boxes.map((b) => ({ ...b, left: b.left + r.left, top: b.top + r.top }));
  const plots = [...root.querySelectorAll<HTMLElement & { __qzPlot?: uPlot }>(".uplot")].flatMap((el) => {
    const u = el.__qzPlot, r = u?.ctx?.canvas?.getBoundingClientRect?.();
    return u && r ? at(r, plotWords(u)) : [];
  });
  return plots.concat([...root.querySelectorAll("canvas")].flatMap((c) => {
    const words = noted.get(c), ctx = words && c.getContext("2d");
    return ctx ? at(c.getBoundingClientRect(), wordBoxes(ctx, words)) : [];
  }));
}
