// A reference line's label on the canvas: its text with a halo in the plot's colour (gridlines and ticks do not show through the
// glyphs), clear of the tick marks and the frame, and a few px away from its own line. The export's twin is
// `calc/figure_refline_box.py`; `tests/fixtures/wire/refline_look.json` pins the spec both read, and both use the same pad.
import type { Reach } from "./noteFace";
import type { RefLabelSpec } from "./refLineLook";

export interface LabelBox { left: number; top: number; width: number; height: number }

/** The backing's pad round the text, in font heights (the export's `PAD_EM`). */
export const REF_PAD_EM = 0.15;
/** Clear space between two rows of top labels, canvas px (1.5 pt, as the export). */
export const REF_ROW_GAP = 2;

/** A line of text's metrics: its width, and the box height with the font's own ascent and descent. */
export function labelMetrics(ctx: CanvasRenderingContext2D, text: string, fontPx: number): { width: number; ascent: number; height: number } {
  const m = ctx.measureText(text);
  const ascent = m.fontBoundingBoxAscent ?? 0.8 * fontPx;
  const descent = m.fontBoundingBoxDescent ?? 0.2 * fontPx;
  return { width: m.width, ascent, height: ascent + descent };
}

/** The box of a label (text size `w` x `h`): `at` is the point of the frame or the line it stands off by `sp.dx` / `sp.dy`, `reach` the inward
 *  tick marks of the side `sp.tick` names, `pr` canvas px per css px. The backing's pad is part of the box. */
export function refLabelBox(sp: RefLabelSpec, at: { x: number; y: number }, w: number, h: number, fontPx: number, reach: Reach, pr: number): LabelBox {
  const pad = REF_PAD_EM * fontPx;
  const width = w + 2 * pad, height = h + 2 * pad;
  let x = at.x + sp.dx * pr, y = at.y + sp.dy * pr;
  if (sp.tick === "top") y += reach.top;
  else if (sp.tick === "bottom") y -= reach.bottom;
  else if (sp.tick === "left") x += reach.left;
  else if (sp.tick === "right") x -= reach.right;
  const left = sp.ha === "left" ? x : sp.ha === "right" ? x - width : x - width / 2;
  const top = sp.va === "top" ? y : sp.va === "bottom" ? y - height : y - height / 2;
  return { left, top, width, height };
}

/** Paint a label: a halo (a stroke in `paper`, `REF_PAD_EM` of the font on every side) under the glyphs, then the text in the fill colour and
 *  opacity the caller set. The halo clears gridlines and ticks under the letters and hides no more of a curve than the letters do. */
export function paintLabel(ctx: CanvasRenderingContext2D, text: string, box: LabelBox, ascent: number, fontPx: number, paper: string | undefined): void {
  const pad = REF_PAD_EM * fontPx;
  ctx.textAlign = "left";
  ctx.textBaseline = "alphabetic";
  if (paper) {
    ctx.save();
    ctx.globalAlpha = 1;
    ctx.strokeStyle = paper;
    ctx.lineWidth = 2 * pad;
    ctx.lineJoin = "round";
    ctx.setLineDash([]);
    ctx.strokeText(text, box.left + pad, box.top + pad + ascent);
    ctx.restore();
  }
  ctx.fillText(text, box.left + pad, box.top + pad + ascent);
}
