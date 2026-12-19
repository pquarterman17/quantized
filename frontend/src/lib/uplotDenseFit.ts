// The canvas half of the smooth fit curve (lib/fitDense.ts): the dense grid a fit overlay carries, drawn in place of the
// polyline through the data rows. A startup chunk (the region-decor module re-exports it), so the eager bundle holds only
// the few lines that ask for it (lib/uplotSeries.ts, lib/uplotOpts.ts).
//
// `denseSeries` decides, per overlay, whether its dense grid is valid for the payload the plot is about to draw (the plot's
// columns are an affine copy of the ones the grid was derived for: lib/fitDense.placeDenseOverlay); the series of a valid
// overlay get no uPlot path (their rows stay in the data for the legend, the cursor readout and the hit test) and
// `denseFitPlugin` strokes the grid, and shades band edges / peak components, with each series' own colour, width and dash.
// An overlay that is not valid draws its rows as it always did. Pure canvas, no store.

import type uPlot from "uplot";

import { placeDenseOverlay, type DenseCurve } from "./fitDense";
import type { PlotPayload } from "./plotdata";

/** A dense curve as drawn, with the shade it makes with another series (a band's lower edge up to its upper edge, a peak
 *  down to the fitted baseline): `to` is that series' uPlot index. */
export interface DenseDraw extends DenseCurve {
  fill?: { color: string; to: number };
}

/** Display series index (0-based, as `payload.series`) -> its dense curve, for every overlay whose grid is valid here. */
export function denseSeries(payload: PlotPayload): Map<number, DenseDraw> {
  const out = new Map<number, DenseDraw>();
  if (payload.decimated || payload.blockRows || payload.xCategories || payload.yCategories || payload.yShift) return out;
  const groups = new Map<object, Map<number, number>>();
  payload.series.forEach((s, i) => {
    if (!s.dense) return;
    const g = groups.get(s.dense.of) ?? new Map<number, number>();
    g.set(s.dense.edge, i);
    groups.set(s.dense.of, g);
  });
  for (const [of, at] of groups) {
    const d = of as NonNullable<PlotPayload["series"][number]["dense"]>["of"];
    const edges = d.edges?.length ?? 0;
    const head = at.get(-1);
    if (head === undefined || at.size !== edges + 1 || [...Array(edges).keys()].some((k) => !at.has(k))) continue; // a band the grid has no edges for is not drawn half smooth
    const placed = placeDenseOverlay(d, edges, (k) => payload.data[(k < 0 ? head : at.get(k)!) + 1] as (number | null)[], payload.data[0] as (number | null)[]);
    if (!placed) continue;
    for (const [k, curve] of placed) out.set(k < 0 ? head : at.get(k)!, curve);
  }
  return out;
}

const finite = (v: number | null | undefined): v is number => typeof v === "number" && Number.isFinite(v);
type DenseSeries = uPlot.Series & { qzDense?: DenseDraw };

/** The plugin that draws every series carrying `qzDense`, after uPlot has drawn the rest. */
export function denseFitPlugin(): uPlot.Plugin {
  return { hooks: { draw: drawDense } };
}

function drawDense(u: uPlot): void {
  const all = u.series as DenseSeries[];
  if (!all.some((s) => s.qzDense && s.show !== false)) return;
  const { ctx } = u;
  const { left, top, width, height } = u.bbox;
  const ratio = typeof devicePixelRatio === "number" && devicePixelRatio > 0 ? devicePixelRatio : 1;
  const xKey = all[0]?.scale ?? "x";
  const horizontal = (u.scales[xKey]?.ori ?? 0) === 0;
  const logOf = (key: string) => (u.scales[key]?.distr as number | undefined) === 3;
  const point = (key: string, x: number, y: number): [number, number] | null => {
    if ((logOf(xKey) && x <= 0) || (logOf(key) && y <= 0)) return null; // a log axis cannot place it: break the line there
    const px = u.valToPos(x, xKey, true), py = u.valToPos(y, key, true);
    if (!Number.isFinite(px) || !Number.isFinite(py)) return null;
    return horizontal ? [px, py] : [py, px];
  };
  /** Contiguous stretches of `[from, to)` where `ok(i)` holds. */
  const stretches = (from: number, to: number, ok: (i: number) => boolean): [number, number][] => {
    const out: [number, number][] = [];
    for (let i = from; i < to; i++) {
      if (!ok(i)) continue;
      let j = i;
      while (j + 1 < to && ok(j + 1)) j++;
      out.push([i, j + 1]);
      i = j;
    }
    return out;
  };
  const line = (d: DenseDraw, key: string): Path2D => {
    const p = new Path2D();
    for (const [from, to] of d.runs) {
      for (const [a, b] of stretches(from, to, (i) => finite(d.y[i]) && point(key, d.x[i]!, d.y[i]!) !== null)) {
        for (let i = a; i < b; i++) {
          const [px, py] = point(key, d.x[i]!, d.y[i]!)!;
          if (i === a) p.moveTo(px, py); else p.lineTo(px, py);
        }
      }
    }
    return p;
  };
  ctx.save();
  ctx.beginPath();
  ctx.rect(left, top, width, height);
  ctx.clip();
  // Shades first (under every stroke): this curve forward, the curve it shades to backward, per run.
  for (const s of all) {
    const d = s.qzDense;
    const other = d?.fill ? all[d.fill.to]?.qzDense : undefined;
    if (!d?.fill || !other || s.show === false || all[d.fill.to]!.show === false) continue;
    const keyA = s.scale ?? "y", keyB = all[d.fill.to]!.scale ?? "y";
    const area = new Path2D();
    for (const [from, to] of d.runs) {
      for (const [a, b] of stretches(from, to, (i) => finite(d.y[i]) && finite(other.y[i]) && point(keyA, d.x[i]!, d.y[i]!) !== null && point(keyB, other.x[i]!, other.y[i]!) !== null)) {
        for (let i = a; i < b; i++) {
          const [px, py] = point(keyA, d.x[i]!, d.y[i]!)!;
          if (i === a) area.moveTo(px, py); else area.lineTo(px, py);
        }
        for (let i = b - 1; i >= a; i--) {
          const [px, py] = point(keyB, other.x[i]!, other.y[i]!)!;
          area.lineTo(px, py);
        }
        area.closePath();
      }
    }
    ctx.fillStyle = d.fill.color;
    ctx.fill(area);
  }
  for (const s of all) {
    const d = s.qzDense;
    if (!d || s.show === false || !(typeof s.width === "number" && s.width > 0)) continue;
    const stroke = typeof s.stroke === "function" ? s.stroke(u, all.indexOf(s)) : s.stroke;
    if (typeof stroke !== "string") continue;
    ctx.strokeStyle = stroke;
    ctx.lineWidth = s.width * ratio;
    ctx.lineJoin = "round";
    ctx.setLineDash((s.dash ?? []).map((v) => v * ratio));
    ctx.stroke(line(d, s.scale ?? "y"));
  }
  ctx.restore();
}
