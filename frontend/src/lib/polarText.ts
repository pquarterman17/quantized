// The plot title and the caption of a polar plot with the look the X-Y plot's titles have (`lib/titleLook.ts`): family, colour, size, bold,
// italic, and for the plot title its alignment and dragged offset. The polar plot is one canvas, so `PolarStageCore` draws both from this plan;
// the export takes the same fields through `text_fonts.title` (`lib/polarLegendWire.ts`) and `axis_label_styles.x` (`lib/polarFigureSpec.ts`).
// Pure; no store.

import { cssFamily } from "./annotationFont";
import { FIGURE_FAMILY, figureFont } from "./figureFont";
import { MIN_PX, SCALES, shorten, wrap } from "./panelTitles";
import { titleMost } from "./titleRoom";
import { isBlankTitle } from "./sharedAxisTitle";
import { lookOf } from "./titleLook";
import type { AxisLabelStyle } from "./types";

export interface PolarText {
  /** The plot title's text ("" = none; a hidden title is none) and its look. */
  title: string;
  titleFont?: AxisLabelStyle;
  /** The caption under the circle (the angle axis' title) takes the X title's look. */
  captionStyle?: AxisLabelStyle;
}

export interface TextPlan { font: string; color: string; px: number }

const MARGIN = 12; // px left and right of the plot title
const CIRCLE_PX = 200; // a circle that can still be read, with its angles and its note

/** The canvas font and colour of a title of `px` pixels set by `style`: its own size, bold, italic, family and colour over the defaults. */
export function textPlan(style: AxisLabelStyle | undefined, px: number, ink: string): TextPlan {
  const look = lookOf(style);
  const size = style?.size ?? px;
  const family = look.family ? `${cssFamily(look.family)}, ${FIGURE_FAMILY}` : null;
  const lead = `${style?.italic ? "italic " : ""}${style?.bold ? "bold " : ""}`;
  return { font: family ? `${lead}${size}px ${family}` : figureFont(size, lead), color: look.color ?? ink, px: size };
}

/** The plot title as a `W` x `H` canvas holds it: wrapped at spaces and at its own breaks, smaller where it would take over half the height or the circle's room,
 *  then shortened (the rule of the other stages' titles, `lib/titleRoom`). `band`: the px it takes above the circle, 0 = no title. */
export function laidTitle(ctx: CanvasRenderingContext2D | null, t: PolarText | undefined, px: number, W: number, H: number): { lines: string[]; px: number; band: number } {
  const size = t?.titleFont?.size ?? px, one = titleLine(t, px), room = W - 2 * MARGIN;
  if (!one || !ctx) return { lines: one ? [t!.title] : [], px: size, band: one };
  const was = ctx.font;
  const measure = (s: string, at: number): number => {
    ctx.font = textPlan({ ...t!.titleFont, size: at }, at, "").font;
    return ctx.measureText(s).width;
  };
  const band = (n: number, at: number): number => Math.ceil(n * at * 1.25) + 6;
  const most = titleMost(H, CIRCLE_PX);
  let at = size, lines = [t!.title];
  for (const s of SCALES) {
    at = Math.max(Math.min(MIN_PX, size), size * s);
    lines = wrap(t!.title, room, at, measure);
    if (band(lines.length, at) <= most && lines.every((l) => measure(l, at) <= room)) break;
  }
  const n = Math.max(1, Math.min(lines.length, Math.floor((most - 6) / (at * 1.25))));
  lines = lines.slice(0, n).map((l, i) => (measure(l, at) > room || (i === n - 1 && n < lines.length) ? shorten(l, room, at, measure) : l));
  ctx.font = was;
  return { lines, px: at, band: band(n, at) };
}

/** A canvas title as `smithDraw` / `radarDraw` draw it: one line as it always was, or its typed lines (`laidTitle`). */
export function headTitle(ctx: CanvasRenderingContext2D, title: string, px: number, W: number, H: number): { lines: string[]; px: number; band: number } {
  return title.includes("\n") ? laidTitle(ctx, { title }, px, W, H) : { lines: [title], px, band: title ? px + 6 : 0 };
}

/** The line a plot title takes above the circle, in px (0 = no title): its size and a gap. */
export function titleLine(t: PolarText | undefined, px: number): number {
  const title = t?.title ?? "";
  if (!title.trim() || isBlankTitle(title)) return 0;
  return Math.ceil((t?.titleFont?.size ?? px) * 1.25) + 6;
}

/** Where the plot title's baseline-top starts and how it aligns: left or right edge of the canvas margin, else centred; plus its dragged offset. */
export function titleSpot(style: AxisLabelStyle | undefined, W: number): { x: number; align: CanvasTextAlign; dx: number; dy: number } {
  const look = lookOf(style);
  return look.al === "l" ? { x: MARGIN, align: "left", dx: look.dx ?? 0, dy: look.dy ?? 0 } : look.al === "r" ? { x: W - MARGIN, align: "right", dx: look.dx ?? 0, dy: look.dy ?? 0 } : { x: W / 2, align: "center", dx: look.dx ?? 0, dy: look.dy ?? 0 };
}
