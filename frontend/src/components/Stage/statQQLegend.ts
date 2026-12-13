// The Stat Q-Q's legend (F-932) and where it stands. Origin's Q-Q page keeps it OUTSIDE the frame, right of it and level with its top
// (F-1013, the saved preview of `qq_pareto_looks/qq_looks`); the export anchors the same way (`calc/figure_qq._legend`), so the layout
// (`plotRect`) reserves the room here and the painter draws into it. A canvas too narrow to spare that room falls back to the lower right
// corner inside the frame, which is where the legend stood before.
import { MARK_PT, markScale } from "../../lib/statMarkRule";
import { dashPattern } from "../../lib/dashList";
import { textWidth } from "../../lib/figureTextWidth";
import { LEGACY_TEXT, figureFont, type TextSizes } from "../../lib/niceTicks";
import { cssVar, type Rect, type StatDrawData } from "./statRender";

type QQ = Extract<StatDrawData, { mode: "qq" }>;
const GAP = 8; // between the frame and the legend box
const PAD = 6;
const SWATCH = 22;
const MAX_SHARE = 0.4; // of the canvas width: a wider legend stays inside the frame

type Row = { name: string; kind: "points" | "line" | "band" };

/** The rows drawn: the points and the reference line, and the two band edges only with a band (the export's one row per artist). */
function rows(d: QQ): Row[] {
  const n = d.qqLegend;
  if (!n?.length) return [];
  return [
    { name: n[0] ?? "", kind: "points" },
    { name: n[1] ?? "", kind: "line" },
    ...(d.band ? ([2, 3] as const).map((i) => ({ name: n[i] ?? "", kind: "band" as const })) : []),
  ];
}

function boxWidth(rs: Row[], px: number): number {
  return Math.max(...rs.map((r) => textWidth(r.name, px))) + SWATCH + 3 * PAD;
}

/** The pixels the layout reserves right of the frame for the legend (0 with no legend, or when the canvas is too narrow for it). */
export function qqLegendBand(d: StatDrawData | null, t: TextSizes, canvasW: number): number {
  if (!d || d.mode !== "qq") return 0;
  const rs = rows(d);
  if (!rs.length) return 0;
  const band = Math.ceil(boxWidth(rs, t.legend)) + GAP;
  return band > MAX_SHARE * canvasW ? 0 : band;
}

/** Draw the legend: right of the frame when the layout reserved the room, else the lower right corner inside it. */
export function drawQQLegend(ctx: CanvasRenderingContext2D, rect: Rect, d: QQ, ink: string, muted: string, pointColor: string) {
  const lk = d.qqLooks;
  const rs = rows(d);
  const spec = (r: Row): { color: string; dash: number[] | null } =>
    r.kind === "points" ? { color: pointColor, dash: null }
    : r.kind === "line" ? { color: lk?.lineColor ?? muted, dash: lk?.lineDash ? (dashPattern(lk.lineDash, undefined, 1) ?? []) : [] }
    : { color: lk?.bandColor ?? muted, dash: lk?.bandDash ? (dashPattern(lk.bandDash, undefined, 1) ?? []) : [2, 3] };
  const t = rect.t ?? LEGACY_TEXT;
  const px = t.legend, lh = px * 1.4;
  ctx.save();
  ctx.font = figureFont(px);
  const w = boxWidth(rs, px);
  const h = rs.length * lh + 2 * PAD - (lh - px);
  const outside = qqLegendBand(d, t, rect.canvasW ?? Infinity) > 0;
  const x = outside ? rect.x + rect.w + GAP : rect.x + rect.w - w - rect.w * 0.03;
  const y = outside ? rect.y : rect.y + rect.h - h - rect.h * 0.03;
  ctx.globalAlpha = outside ? 1 : 0.9;
  ctx.fillStyle = cssVar("--axes-bg", "#fff");
  ctx.fillRect(x, y, w, h);
  ctx.globalAlpha = 1;
  ctx.strokeStyle = ink;
  ctx.lineWidth = outside ? 1 : 0.8;
  ctx.strokeRect(x, y, w, h);
  ctx.textAlign = "left";
  ctx.textBaseline = "middle";
  rs.forEach((r, i) => {
    const cy = y + PAD + i * lh + px / 2;
    const { color, dash } = spec(r);
    ctx.strokeStyle = color;
    ctx.fillStyle = color;
    if (dash === null) {
      ctx.beginPath();
      ctx.arc(x + PAD + SWATCH / 2, cy, (MARK_PT.qqPoint * markScale(rect.w)) / 2, 0, 2 * Math.PI);
      ctx.fill();
    } else {
      ctx.setLineDash(dash);
      ctx.beginPath();
      ctx.moveTo(x + PAD, cy);
      ctx.lineTo(x + PAD + SWATCH, cy);
      ctx.stroke();
      ctx.setLineDash([]);
    }
    ctx.fillStyle = ink;
    ctx.fillText(r.name, x + 2 * PAD + SWATCH, cy);
  });
  ctx.restore();
}
