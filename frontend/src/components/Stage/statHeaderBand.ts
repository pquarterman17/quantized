// The header band of an Origin box page whose TOP X labels show the Comments row (mcm Graph124 / Graph125, F-1302, F-1480): a filled row ABOVE
// the frame, one cell per run of equal comments, the comment centred in it. Origin keeps the value axis where it was (0.20 sits on the band's
// lower edge), so the band is layout room added over the frame, on screen (`plotRect`, `drawHeaderBand`) and in the export
// (`calc/figure_stat_band.py`, fed by `bandWire`).
//
//  - FILL: Origin's default `#C5DBED` (owner decision 2026-12-17, F-1451): the fill colour itself is stored in a page-stream packing nothing reads, and both
//    corpus pages use the default. The band is drawn only where the proven top-label flag is set (`OriginFigure.stat_header_band`, F-1480).
//  - HEIGHT: 1.53 em of the tick-label font, measured on Origin's own pictures of both pages (64 and 62 px between the frame lines at 41.9 and 40.5 px
//    of em: 1.53 and 1.53). A measurement, not a decoded field (F-1481).
//  - CELLS: the equal neighbours of the texts are one cell, split half way between the two boxes either side of the boundary (Graph124: 797 against
//    797.5 px measured); the first and last cell reach the frame's sides. Text black on the light fill in every theme, lines in the frame's colour.
//  - Never drawn: a legend that goes outside the plot stands over the frame (the band would be under it).

import { figureFont } from "../../lib/niceTicks";
import type { StatAxisView } from "../../lib/statAxisView";
import type { CategorySlot } from "../../lib/statstage";
import { legendDomain, legendPlace } from "./statPageMarks";
import type { Rect, StatDrawData } from "./statRender";
import { slotPlan } from "./statRenderSlots";

/** Origin's default fill of a label band (Origin's "TopLabels/FillColor" `0x01EDDBC5`). */
export const BAND_FILL = "#C5DBED";
/** The band's height in em of the tick-label font (measured, F-1481). */
export const BAND_EM = 1.53;
const BAND_INK = "#000000";

/** One cell of the band: its text and its extent as fractions of the plot's width. */
export interface BandCell { text: string; x0: number; x1: number }
/** The band on the export's wire (`stat_axes.band`): its cells, fill and height in em. */
export interface BandWire { cells: BandCell[]; fill: string; em: number }

/** The band's height in px for tick text of `tickPx`. */
export const bandHeight = (tickPx: number): number => Math.round(tickPx * BAND_EM);

/** The cells of `texts` (one per axis slot) standing at `cx` (fractions of the plot width): a run of equal texts is one cell. */
export function bandCells(texts: readonly string[], cx: readonly number[]): BandCell[] {
  const cells: BandCell[] = [];
  let a = 0;
  for (let i = 1; i <= texts.length; i++) {
    if (i < texts.length && texts[i] === texts[a]) continue;
    cells.push({ text: texts[a], x0: a === 0 ? 0 : (cx[a - 1] + cx[a]) / 2, x1: i === texts.length ? 1 : (cx[i - 1] + cx[i]) / 2 });
    a = i;
  }
  return cells;
}

type Kind = Extract<StatDrawData, { mode: "box" | "violin" | "strip" }>;
const groupLabels = (d: Kind): string[] => (d.mode === "box" ? d.boxes.map((b) => b.label) : d.mode === "strip" ? d.points.map((g) => g.label) : d.violins.map((v) => v.label));

/** The band `d` is drawn with, or null (no band asked, texts that do not name the drawn axis, or a legend outside the plot). */
export function bandOf(d: StatDrawData | null): BandCell[] | null {
  if (!d || (d.mode !== "box" && d.mode !== "violin" && d.mode !== "strip")) return null;
  const texts = d.bandTexts;
  if (!texts?.length || texts.some((t) => t === "")) return null;
  if (d.pageMarks?.legend && d.showLegend !== false && legendPlace(d, legendDomain(d)).loc === "outside") return null;
  const plan = slotPlan(d.slots, groupLabels(d));
  if (plan.slots.length !== texts.length) return null;
  return bandCells(texts, plan.slots.map((s: CategorySlot) => s.cx));
}

/** The band on the export's wire, or null. */
export function bandWire(d: StatDrawData | null): BandWire | null {
  const cells = bandOf(d);
  return cells ? { cells, fill: BAND_FILL, em: BAND_EM } : null;
}

/** The band's cells cut with an ellipsis until each fits its cell (`maxW` px). */
function fitted(ctx: CanvasRenderingContext2D, text: string, maxW: number): string {
  if ((ctx.measureText?.(text)?.width ?? 0) <= maxW) return text;
  let t = text;
  while (t.length > 1 && ctx.measureText(`${t}…`).width > maxW) t = t.slice(0, -1);
  return `${t}…`;
}

/** Paint the band over `rect`'s top edge: fill, the outline and the cell dividers in `line`, the texts centred. `rect.band` is its height. */
export function drawHeaderBand(ctx: CanvasRenderingContext2D, rect: Rect, cells: readonly BandCell[], line: string): void {
  const h = rect.band ?? 0;
  if (h <= 0 || !cells.length) return;
  const y0 = rect.y - h;
  ctx.save();
  ctx.fillStyle = BAND_FILL;
  ctx.fillRect(rect.x, y0, rect.w + 1, h);
  ctx.strokeStyle = line;
  ctx.lineWidth = 1;
  ctx.beginPath();
  ctx.rect(rect.x + 0.5, y0 + 0.5, rect.w, h);
  for (const c of cells.slice(1)) {
    const x = Math.round(rect.x + c.x0 * rect.w) + 0.5;
    ctx.moveTo(x, y0 + 0.5);
    ctx.lineTo(x, rect.y + 0.5);
  }
  ctx.stroke();
  ctx.fillStyle = BAND_INK;
  ctx.font = figureFont(rect.t?.tick ?? 11);
  ctx.textAlign = "center";
  ctx.textBaseline = "middle";
  for (const c of cells) {
    const w = (c.x1 - c.x0) * rect.w;
    ctx.fillText(fitted(ctx, c.text, Math.max(8, w - 8)), rect.x + ((c.x0 + c.x1) / 2) * rect.w, y0 + h / 2 + 0.5);
  }
  ctx.restore();
}

/** `out` with the band of `draw` on `statAxes.band` (the page's own object, read by `calc/figure_stat_axes`); `out` itself when there is none. */
export function withBandAxes<T extends { statAxes?: StatAxisView }>(out: T, draw: StatDrawData | null): T {
  const band = bandWire(draw);
  return band ? { ...out, statAxes: { ...(out.statAxes ?? {}), band } as StatAxisView } : out;
}
