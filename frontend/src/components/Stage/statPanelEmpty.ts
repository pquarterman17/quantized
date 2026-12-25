// Why a statistics panel of an Origin page draws no box or violin: the layer's saved axis range holds none of the plot's values (a page whose
// two layers carry each other's ranges, soil deep Graph13). The panel then shows what the page shows, an empty frame; this says so instead of leaving
// it to read as a failed import.
import type { Rect, StatDrawData } from "./statRender";
import { boxValueDomain, drawMarks, violinValueDomain } from "./statDrawMarks";

const fmt = (v: number): string => String(+v.toPrecision(3));

/** The one-line reason a panel's plot is outside its own axis range, or null (it draws something, or it is no box / violin plot). */
export function emptyPanelNote(d: StatDrawData | null): string | null {
  if (!d || (d.mode !== "box" && d.mode !== "violin")) return null;
  const view = d.view?.y;
  if (!view || !view.every(Number.isFinite)) return null;
  const m = drawMarks(d);
  const [lo, hi] = d.mode === "violin" ? violinValueDomain(d, m) : boxValueDomain(d.boxes, m);
  if (![lo, hi].every(Number.isFinite)) return null;
  const [a, b] = [Math.min(...view), Math.max(...view)];
  if (hi >= a && lo <= b) return null;
  return `Nothing is drawn here: this graph's values (${fmt(lo)} to ${fmt(hi)}) lie outside the axis range the page saved for this layer (${fmt(a)} to ${fmt(b)}).`;
}

/** `text` wrapped to the plot's width and centred in the frame, in the muted ink. */
export function drawPanelNote(ctx: CanvasRenderingContext2D, rect: Rect, text: string, ink: string): void {
  ctx.save();
  ctx.fillStyle = ink;
  ctx.font = "italic 11px sans-serif";
  ctx.textAlign = "center";
  ctx.textBaseline = "middle";
  const lines: string[] = [];
  let line = "";
  for (const word of text.split(" ")) {
    const next = line ? `${line} ${word}` : word;
    if (line && ctx.measureText(next).width > rect.w - 16) {
      lines.push(line);
      line = word;
    } else line = next;
  }
  lines.push(line);
  lines.forEach((l, k) => ctx.fillText(l, rect.x + rect.w / 2, rect.y + rect.h / 2 + (k - (lines.length - 1) / 2) * 14));
  ctx.restore();
}
