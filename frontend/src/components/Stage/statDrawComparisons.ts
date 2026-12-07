// Paints the significance brackets / compact letters of a categorical draw
// (gap audit 8 lane SIG). The geometry is already laid out in the plot's own
// units (`statCompareLayout`: axis slot + value y), so this only maps it to
// pixels; the export draws the same geometry (`calc.figure_stat_comparisons`).

import type { ComparisonMarks } from "../../lib/statComparisons";
import type { CategorySlot } from "../../lib/statstage";
import type { Rect } from "./statRender";
import { LEGACY_TEXT, figureFont } from "../../lib/niceTicks";
import { cssFamily } from "../../lib/annotationFont";
import type { SigLookWire } from "../../lib/sigLook";
import { FIGURE_FAMILY } from "../../lib/figureFont";

/** The canvas font of the marks: the plot's own unless the look sets a family, size (points; 4/3 px each) or bold. */
export function sigFont(plainPx: number, look: SigLookWire | null | undefined): string {
  if (!look || (look.family === null && look.size === null && !look.bold)) return figureFont(plainPx);
  const px = look.size === null ? plainPx : Math.round(look.size * (4 / 3) * 100) / 100;
  const family = look.family === null ? FIGURE_FAMILY : `${cssFamily(look.family)}, ${FIGURE_FAMILY}`;
  return `${look.bold ? "bold " : ""}${px}px ${family}`;
}

/** Brackets (a line with two end ticks and its label above) and letters, in
 *  `ink`, over the plot rect. `slots` is the axis's slot list, `vy` the value
 *  -> pixel map the glyphs were drawn with. */
export function drawComparisons(
  ctx: CanvasRenderingContext2D,
  rect: Rect,
  slots: readonly CategorySlot[],
  vy: (v: number) => number,
  c: ComparisonMarks | null | undefined,
  ink: string,
) {
  if (!c || (!c.brackets.length && !c.letters.length)) return;
  const sx = (slot: number) => rect.x + slots[slot].cx * rect.w;
  ctx.save();
  const look = c.look ?? null;
  const color = look?.color ?? ink;
  ctx.strokeStyle = color;
  ctx.fillStyle = color;
  ctx.lineWidth = look?.line_width ?? 1;
  ctx.font = sigFont((rect.t ?? LEGACY_TEXT).legend, look);
  ctx.textAlign = "center";
  ctx.textBaseline = "bottom";
  const plainPx = (rect.t ?? LEGACY_TEXT).legend;
  for (const b of c.brackets) {
    if (!slots[b.a] || !slots[b.b]) continue;
    const x1 = sx(b.a);
    const x2 = sx(b.b);
    const y = vy(b.y);
    const yt = vy(b.y - (b.tick ?? c.tick));
    if (b.look) { // a bracket placed by hand with a look of its own (`lib/sigHand`)
      ctx.strokeStyle = ctx.fillStyle = b.look.color ?? ink;
      ctx.lineWidth = b.look.line_width ?? 1;
      ctx.font = sigFont(plainPx, b.look);
    }
    ctx.beginPath();
    ctx.moveTo(x1, yt);
    ctx.lineTo(x1, y);
    ctx.lineTo(x2, y);
    ctx.lineTo(x2, yt);
    ctx.stroke();
    ctx.fillText(b.label, (x1 + x2) / 2, y - 1);
    if (b.look) { // back to the marks' own look for the next bracket
      ctx.strokeStyle = ctx.fillStyle = color;
      ctx.lineWidth = look?.line_width ?? 1;
      ctx.font = sigFont(plainPx, look);
    }
  }
  for (const l of c.letters) {
    if (slots[l.slot]) ctx.fillText(l.text, sx(l.slot), vy(l.y));
  }
  ctx.restore();
}
