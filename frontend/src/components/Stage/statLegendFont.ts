// The legend's font on a Stat Stage canvas (`PlotView.legendFont`, #1276). A facet grid and a flat plot paint their
// legends (the split histogram's series, the split violin's levels, the paired directions, the lollipop's whisker
// key, the marginal's corner key) with it; with no font set the painters keep their own. The canvas painters take no options object, so the font is held for the
// duration of ONE synchronous paint (`paintWithLegendFont`) and read back by `legendCtxFont` where a legend sets
// its `ctx.font`; nothing outside a paint ever sees it.

import type { SeriesLook } from "../../lib/statSeriesLooks";
import { paintStatBar } from "./statBarPaint";
import { noteDrawnText } from "./statTitleHit";
import { familyStack } from "../../lib/legendLookCss";
import type { LegendLook } from "../../lib/legendLookRead";
import type { AxisLabelStyle } from "../../lib/types";
import { FIGURE_FAMILY, figureFont } from "../../lib/figureFont";

let current: AxisLabelStyle | undefined;
let currentLook: LegendLook | undefined; // the legend box look of the same paint: text family and colour, the key's frame and background
let fallbackPx = 11; // the legend size of a paint whose font sets none (`textSizes(w).legend`, item 52)

/** Run one synchronous paint with `font` as the legend font (undefined: the painters' own 11 px). */
export function paintWithLegendFont<T>(font: AxisLabelStyle | undefined, paint: () => T, defaultPx = 11, look?: LegendLook): T {
  current = font;
  currentLook = look;
  fallbackPx = defaultPx;
  try {
    return paint();
  } finally {
    current = undefined;
    currentLook = undefined;
    fallbackPx = 11;
  }
}

/** The `ctx.font` of a legend row: the user's size / bold / italic, else the painters' 11 px figure face. */
export function legendCtxFont(): string {
  return `${current?.italic ? "italic " : ""}${current?.bold ? "bold " : ""}${current?.size ?? fallbackPx}px ${currentLook?.family ? familyStack(currentLook.family) : FIGURE_FAMILY}`;
}

/** The size of a legend row's text in this paint (the user's, else the stage's own `textSizes(w).legend`), px. */
export const legendPx = (): number => current?.size ?? fallbackPx;

const KEY_ROW = 11;

/** The marginal corner key's `ctx.font` and its row pitch: the painters' own 9 px figure face with no legend font set, else
 *  the user's size / bold / italic in the same face, the rows spaced to the size so a large key does not overlap. */
export function keyCtxFont(): { font: string; row: number; scale: number } {
  const size = current?.size ?? (fallbackPx === 11 ? 9 : Math.round(fallbackPx * 0.8));
  if (!current?.size && !current?.bold && !current?.italic && fallbackPx === 11) return { font: figureFont(9), row: KEY_ROW, scale: 1 };
  const row = Math.max(KEY_ROW, Math.round(size * 1.25));
  // `scale`: how much the key's fixed pixel offsets (the colour bar's height and label gaps, the size marks' baseline)
  // grow with the rows, so a very large font keeps the room its rows were given.
  return { font: `${current?.italic ? "italic " : ""}${current?.bold ? "bold " : ""}${size}px ${FIGURE_FAMILY}`, row, scale: row / KEY_ROW };
}

const KEY_ROW_PX = 16;
const SWATCH = 10;

/** The pitch of a legend's rows: 16 px, or 1.25 x the user's legend size once that is larger, so a big font never overlaps. */
export function legendRowPitch(): number {
  return Math.max(KEY_ROW_PX, Math.round((current?.size ?? 0) * 1.25));
}

/** The top-right name key of a stat plot (the split histogram's series, a multi-series bar's): one swatch and label per
 *  row, rows spaced by the legend font (`legendRowPitch`), the block moved left as far as the widest label needs so it
 *  stays inside `rect`. Sets `ctx.font` itself. */
export function drawLegendKey(
  ctx: CanvasRenderingContext2D,
  rect: { x: number; y: number; w: number; h: number },
  rows: readonly { label: string; color: string; look?: SeriesLook }[],
  ink: string,
  corner?: "upper left" | "upper right" | "lower left" | "lower right" | "outside",
): void {
  ctx.font = legendCtxFont();
  ctx.textAlign = "left";
  ctx.textBaseline = "middle";
  const pitch = legendRowPitch();
  const widest = Math.max(0, ...rows.map((r) => (ctx.measureText?.(r.label)?.width ?? 0)));
  const text = currentLook?.color ?? ink;
  // The painters' own 120 px inset stays the least; a wide key reaches further left, never past the plot's left edge.
  const hug = rect.x + rect.w - 8 - SWATCH - 6 - widest;
  // a plot with notes decides its corner (`statBarLegendPlace`) on a box at the frame's edge: "upper right" there is the frame's edge here too
  const right = corner === "upper right" ? Math.max(rect.x, hug) : Math.max(rect.x, Math.min(rect.x + rect.w - 120, hug));
  const left = corner === "outside" ? rect.x + rect.w + 16 : corner === "upper left" || corner === "lower left" ? rect.x + 14 : right; // a corner the plot's own notes left free (`statBarLegendPlace`)
  const top = corner === "lower left" || corner === "lower right" ? rect.y + rect.h - 10 - (rows.length - 1) * pitch - pitch / 2 : rect.y + 10;
  paintKeyBox(ctx, left - 6, top - pitch / 2 - 2, SWATCH + 6 + widest + 12, rows.length * pitch + 4);
  rows.forEach((r, k) => {
    const y = top + k * pitch;
    if (r.look) paintStatBar(ctx, r.color, r.look, left, y - SWATCH / 2, SWATCH, SWATCH); // wave 50: the series' fill, pattern and border
    else {
      ctx.fillStyle = r.color;
      ctx.fillRect(left, y - SWATCH / 2, SWATCH, SWATCH);
    }
    ctx.fillStyle = text;
    ctx.fillText(r.label, left + SWATCH + 6, y);
    noteDrawnText(ctx, { kind: "legend", index: k, text: r.label, box: { left: left + SWATCH + 6, top: y - pitch / 2, width: ctx.measureText?.(r.label)?.width ?? 0, height: pitch } }); // the row's text, for typing it in place
  });
}

/** The key's background and frame (`PlotView.legendLook`): none unless the look sets them, so a key nobody touched is the key it was. */
function paintKeyBox(ctx: CanvasRenderingContext2D, x: number, y: number, w: number, h: number): void {
  const l = currentLook;
  if (l?.bg) {
    ctx.fillStyle = l.bg;
    ctx.globalAlpha = l.bgOpacity ?? 1;
    ctx.fillRect(x, y, w, h);
    ctx.globalAlpha = 1;
  }
  if (l && (l.frameWidth !== undefined || l.frameColor) && l.frameWidth !== 0) {
    ctx.strokeStyle = l.frameColor ?? "#808080";
    ctx.lineWidth = l.frameWidth ?? 1;
    ctx.strokeRect(x, y, w, h);
  }
}

/** The height of the one-row legend `drawLegendRow` stands in above the frame. */
export const legendRowHeight = (): number => legendRowPitch() + 6;

/** One row of name keys ABOVE the frame, left-aligned with it, no box (a cumulative line ends in the upper right corner, so no
 *  corner is free): one swatch and label per entry, side by side in `rows` order. The export's twin is `ncol=<entries>`,
 *  `loc="lower left"`, `bbox_to_anchor=(0, 1.0x)`. Sets `ctx.font` itself. */
export function drawLegendRow(
  ctx: CanvasRenderingContext2D,
  rect: { x: number; y: number },
  rows: readonly { label: string; color: string }[],
  ink: string,
): void {
  ctx.font = legendCtxFont();
  ctx.textAlign = "left";
  ctx.textBaseline = "middle";
  const y = rect.y - legendRowHeight() / 2;
  let x = rect.x;
  for (const r of rows) {
    ctx.fillStyle = r.color;
    ctx.fillRect(x, y - SWATCH / 2, SWATCH, SWATCH);
    ctx.fillStyle = currentLook?.color ?? ink;
    ctx.fillText(r.label, x + SWATCH + 6, y);
    x += SWATCH + 6 + (ctx.measureText?.(r.label)?.width ?? 0) + 16;
  }
}
