// Paints one violin of the plain violin plot: its body (fill, border), the inner marks and the mean marker (plan item 53, S31, S32). A violin
// with no look has the long-standing body and the inner box; the inner bar and the median dot take the shared rule's sizes (`lib/statMarkRule`,
// the export's own numbers scaled to the plot), so the screen and the figure keep one look. The export twin is `calc/figure_violin_look.py`,
// which reads the same wire object (`lib/statModeLookWire`).

import { innerLines, MARK_PT } from "../../lib/statMarkRule";
import { VIOLIN_DEFAULTS, type ViolinLookWire } from "../../lib/statModeLookWire";
import type { ViolinPoint } from "../../lib/statstage";
import { resolveToHex } from "../../lib/color";
import { glyphColor } from "../../lib/statColor";
import type { ResolvedStatMarks } from "../../lib/statMarks";
import { violinLooksWire } from "../../lib/statModeLookWire";
import { drawMarkSymbol } from "./statBoxLookPaint";
import type { StatDrawData } from "./statRender";

/** The wire object of every violin of `d` (null: no look), as the screen and the export both read it. */
export function violinLooksOf(d: Extract<StatDrawData, { mode: "violin" }>, m: ResolvedStatMarks): (ViolinLookWire | null)[] | undefined {
  if (!m.modeLooks) return undefined;
  const bases = d.violins.map((_, i) => resolveToHex(glyphColor(d.colorLevels, i)) ?? "#000000");
  return violinLooksWire(m.modeLooks, d.violins.map((v) => v.label), bases);
}

export interface ViolinPaint {
  outline: readonly ViolinPoint[];
  cx: number;
  /** Half the violin's width in px. */
  hw: number;
  vy: (v: number) => number;
  /** The group's colour. */
  color: string;
  ink: string;
  hollow: string;
  quartiles: readonly [number, number, number];
  mean: number | null;
  wire: ViolinLookWire | null;
  /** Screen px per export pt (`markScale`). */
  scale: number;
}

export function paintViolin(ctx: CanvasRenderingContext2D, p: ViolinPaint): void {
  const { outline, cx, hw, vy, wire } = p;
  ctx.beginPath();
  outline.forEach((pt, k) => {
    const px = cx + pt.halfWidth * hw;
    const py = vy(pt.value);
    if (k === 0) ctx.moveTo(px, py);
    else ctx.lineTo(px, py);
  });
  for (let k = outline.length - 1; k >= 0; k--) ctx.lineTo(cx - outline[k].halfWidth * hw, vy(outline[k].value));
  ctx.closePath();
  ctx.globalAlpha = wire?.fill_alpha ?? VIOLIN_DEFAULTS.fillAlpha;
  ctx.fillStyle = wire?.fill ?? p.color;
  ctx.fill();
  ctx.globalAlpha = 1;
  ctx.strokeStyle = wire?.edge ?? p.color;
  ctx.lineWidth = wire?.edge_width ?? VIOLIN_DEFAULTS.edgeWidth;
  ctx.stroke();

  const kind = wire?.inner ?? "box";
  const ink = wire?.inner_color ?? p.ink;
  const [q1, med, q3] = p.quartiles;
  if (kind === "box") {
    // the BOX's semantics (the export's `draw_violin_inner`): a thick bar from q1 to q3 and a hollow dot at the median
    ctx.strokeStyle = ink;
    ctx.lineWidth = wire?.inner_width ?? MARK_PT.violinBar * p.scale;
    ctx.beginPath();
    ctx.moveTo(cx, vy(q1));
    ctx.lineTo(cx, vy(q3));
    ctx.stroke();
    ctx.fillStyle = p.hollow;
    ctx.lineWidth = MARK_PT.violinDotEdge * p.scale;
    ctx.beginPath();
    ctx.arc(cx, vy(med), (MARK_PT.violinDot * p.scale) / 2, 0, 2 * Math.PI);
    ctx.fill();
    ctx.stroke();
  } else if (kind !== "none") {
    ctx.strokeStyle = ink;
    for (const l of innerLines(kind, p.quartiles, outline)) {
      ctx.lineWidth = wire?.inner_width ?? (l.dashed ? 1 : 2);
      ctx.setLineDash(l.dashed ? [4, 3] : []);
      ctx.beginPath();
      ctx.moveTo(cx - l.half * hw, vy(l.value));
      ctx.lineTo(cx + l.half * hw, vy(l.value));
      ctx.stroke();
    }
    ctx.setLineDash([]);
  }
  if (wire?.mean && p.mean !== null && Number.isFinite(p.mean)) drawMarkSymbol(ctx, wire.mean, cx, vy(p.mean));
}
