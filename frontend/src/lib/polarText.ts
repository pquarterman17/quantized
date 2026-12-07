// The plot title and the caption of a polar plot with the look the X-Y plot's titles have (`lib/titleLook.ts`): family, colour, size, bold,
// italic, and for the plot title its alignment and dragged offset. The polar plot is one canvas, so `PolarStageCore` draws both from this plan;
// the export takes the same fields through `text_fonts.title` (`lib/polarLegendWire.ts`) and `axis_label_styles.x` (`lib/polarFigureSpec.ts`).
// Pure; no store.

import { cssFamily } from "./annotationFont";
import { FIGURE_FAMILY, figureFont } from "./figureFont";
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

/** The canvas font and colour of a title of `px` pixels set by `style`: its own size, bold, italic, family and colour over the defaults. */
export function textPlan(style: AxisLabelStyle | undefined, px: number, ink: string): TextPlan {
  const look = lookOf(style);
  const size = style?.size ?? px;
  const family = look.family ? `${cssFamily(look.family)}, ${FIGURE_FAMILY}` : null;
  const lead = `${style?.italic ? "italic " : ""}${style?.bold ? "bold " : ""}`;
  return { font: family ? `${lead}${size}px ${family}` : figureFont(size, lead), color: look.color ?? ink, px: size };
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
  const margin = 12;
  return look.al === "l" ? { x: margin, align: "left", dx: look.dx ?? 0, dy: look.dy ?? 0 } : look.al === "r" ? { x: W - margin, align: "right", dx: look.dx ?? 0, dy: look.dy ?? 0 } : { x: W / 2, align: "center", dx: look.dx ?? 0, dy: look.dy ?? 0 };
}
