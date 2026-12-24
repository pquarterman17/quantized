// The canvas half of a fill between two curves that sit in DIFFERENT X blocks of one overlay (F-1380): the cells of trans
// `sm_prediction_transition_changed` `Figure`, whose 32 plots each come from their own workbook. uPlot's own band (`uplotFill`)
// needs both series defined at the same data rows, which two blocks never are, so this plugin fills the polygon itself. The
// partner is interpolated onto the curve's X only inside the X range BOTH curves cover (no area is invented beyond either),
// and only for a curve that is a clean run: finite rows with no gap, X strictly monotone. Anything else draws no band (the
// importer's notice is about pages nothing draws). Two curves of ONE block whose X goes back are filled row by row (`rowBand`). The export does the same in `calc/figure_fill_cross.py`; keep the two in step.

import type uPlot from "uplot";

import type { SeriesStyle } from "./seriesStyleTypes";
import { xMonotone } from "./uplotXOrder";

type Num = number | null | undefined;
type Pt = [number, number];
/** One filled piece in data coordinates; `above`: the styled curve lies above its partner here (the region below it takes `below`). */
export interface CrossPiece { above: boolean; pts: Pt[] }

const ok = (v: Num): v is number => v != null && Number.isFinite(v);

/** The curve's (x, y) points in ascending X, or null: fewer than two points, a gap between its finite rows, or X not strictly monotone. */
function run(xs: ArrayLike<Num>, ys: ArrayLike<Num>): { x: number[]; y: number[] } | null {
  const x: number[] = [], y: number[] = [];
  let first = -1, last = -1;
  for (let i = 0; i < ys.length; i++) {
    if (!ok(xs[i]) || !ok(ys[i])) continue;
    if (first < 0) first = i;
    last = i;
    x.push(xs[i] as number); y.push(ys[i] as number);
  }
  if (x.length < 2 || last - first + 1 !== x.length) return null;
  const up = x[1] > x[0];
  for (let i = 1; i < x.length; i++) if (up ? !(x[i] > x[i - 1]) : !(x[i] < x[i - 1])) return null;
  return up ? { x, y } : { x: x.reverse(), y: y.reverse() };
}

const at = (c: { x: number[]; y: number[] }, v: number): number => {
  let j = 1;
  while (j < c.x.length - 1 && c.x[j] < v) j++;
  const t = (v - c.x[j - 1]) / (c.x[j] - c.x[j - 1]);
  return c.y[j - 1] + (c.y[j] - c.y[j - 1]) * t;
};

/** The piece(s) between two curves over one X interval: the curves crossing inside it make two triangles. */
function segment(x0: number, a0: number, b0: number, x1: number, a1: number, b1: number): CrossPiece[] {
  const d0 = a0 - b0, d1 = a1 - b1;
  if (d0 * d1 < 0) {
    const xc = x0 + ((x1 - x0) * d0) / (d0 - d1), yc = a0 + ((a1 - a0) * (xc - x0)) / (x1 - x0);
    return [{ above: d0 > 0, pts: [[x0, a0], [xc, yc], [x0, b0]] }, { above: d1 > 0, pts: [[xc, yc], [x1, a1], [x1, b1]] }];
  }
  return d0 !== 0 || d1 !== 0 ? [{ above: d0 + d1 > 0, pts: [[x0, a0], [x1, a1], [x1, b1], [x0, b0]] }] : [];
}

/** null when the two columns share a row (the same block: uPlot's own band draws it); else the pieces of the band between them
 *  (empty when it cannot be drawn: no common X range, a gap, X not monotone). */
export function crossBand(xs: ArrayLike<Num>, own: ArrayLike<Num>, other: ArrayLike<Num>): CrossPiece[] | null {
  for (let i = 0; i < own.length; i++) if (ok(own[i]) && ok(other[i]) && ok(xs[i])) return null;
  const a = run(xs, own), b = run(xs, other);
  if (!a || !b) return [];
  const lo = Math.max(a.x[0], b.x[0]), hi = Math.min(a.x[a.x.length - 1], b.x[b.x.length - 1]);
  if (!(lo < hi)) return [];
  const grid = [...new Set([lo, hi, ...a.x.filter((v) => v > lo && v < hi), ...b.x.filter((v) => v > lo && v < hi)])].sort((p, q) => p - q);
  const out: CrossPiece[] = [];
  for (let j = 0; j + 1 < grid.length; j++) {
    out.push(...segment(grid[j], at(a, grid[j]), at(b, grid[j]), grid[j + 1], at(a, grid[j + 1]), at(b, grid[j + 1])));
  }
  return out;
}

/** The band of two curves of ONE block read in row order, as Origin's own fill and matplotlib's `fill_between` do: one piece per pair of
 *  consecutive rows where both curves are finite (what the two lines enclose between those rows), whatever the X does. */
export function rowBand(xs: ArrayLike<Num>, own: ArrayLike<Num>, other: ArrayLike<Num>): CrossPiece[] {
  const out: CrossPiece[] = [];
  for (let i = 0; i + 1 < xs.length; i++) {
    const here = [xs[i], own[i], other[i]], next = [xs[i + 1], own[i + 1], other[i + 1]];
    if (here.every(ok) && next.every(ok)) out.push(...segment(here[0] as number, here[1] as number, here[2] as number, next[0] as number, next[1] as number, next[2] as number));
  }
  return out;
}

/** uPlot fills a series that edges one of its bands with the BAND's colour and drops the series' own fill, so a fill-under on
 *  such a series (its own fill-between, or another series' naming it) is painted here, as the export draws both. Returns the
 *  display-series indices (1-based) that need it. */
export function lostUnderFills(styles: readonly (SeriesStyle | undefined)[] | undefined, plotted: readonly number[] | undefined): number[] {
  const edged = new Set<number>();
  (plotted ?? []).forEach((_c, i) => {
    const f = styles?.[i]?.fill;
    const vs = typeof f === "object" ? plotted!.indexOf(f.vs) : -1;
    if (vs >= 0 && vs !== i) edged.add(i).add(vs);
  });
  return [...edged].filter((i) => styles?.[i]?.fill === "under" && !styles[i]?.stack && !styles[i]?.bars).map((i) => i + 1);
}

/** The area from one curve down to zero (the frame's edge on a log axis), one piece per run of drawn rows. */
function paintUnder(u: uPlot, si: number, step: SeriesStyle["step"]): void {
  const s = u.series[si], xs = u.data[0], ys = u.data[si] as ArrayLike<Num>, key = s?.scale ?? "y";
  if (!s?.show || !(u as uPlot & { bands?: uPlot.Band[] }).bands?.some((b) => b.series[0] === si)) return; // no band drawn (a loop): uPlot filled it itself
  const base = typeof s.fillTo === "function" ? s.fillTo(u, si, s.min!, s.max!) : s.fillTo ?? 0; // the series' own baseline (`fillBase`)
  const zero = (u.scales[key].distr as number) === 3 && !(base > 0) ? u.bbox.top + u.bbox.height : u.valToPos(base, key, true);
  const fill = typeof s.fill === "function" ? s.fill(u, si) : s.fill;
  if (!fill) return;
  const { ctx } = u;
  ctx.beginPath();
  let run: Pt[] = [];
  const close = () => {
    if (run.length > 1) {
      ctx.moveTo(run[0][0], zero);
      for (const [x, y] of run) ctx.lineTo(x, y);
      ctx.lineTo(run[run.length - 1][0], zero);
      ctx.closePath();
    }
    run = [];
  };
  for (let i = 0; i < ys.length; i++) {
    if (!ok(xs[i]) || !ok(ys[i])) { close(); continue; }
    const px = u.valToPos(xs[i] as number, "x", true), py = u.valToPos(ys[i] as number, key, true);
    if (!Number.isFinite(px) || !Number.isFinite(py)) { close(); continue; }
    const last = run[run.length - 1];
    if (last && step === "post") run.push([px, last[1]]);
    if (last && step === "pre") run.push([last[0], py]);
    if (last && step === "mid") run.push([(last[0] + px) / 2, last[1]], [(last[0] + px) / 2, py]);
    run.push([px, py]);
  }
  close();
  ctx.fillStyle = fill as string | CanvasPattern;
  ctx.fill();
}

/** One plugin for every series whose fill names a partner in another block (`plotted[i]` = the channel of display series i). */
export function crossFillPlugins(styles: readonly (SeriesStyle | undefined)[] | undefined, plotted: readonly number[] | undefined): uPlot.Plugin[] {
  const jobs: { own: number; vs: number; above: string; below: string }[] = [];
  (plotted ?? []).forEach((_c, i) => {
    const f = styles?.[i]?.fill;
    const vs = typeof f === "object" ? plotted!.indexOf(f.vs) : -1;
    if (typeof f === "object" && vs >= 0 && vs !== i && f.above && f.below) jobs.push({ own: i + 1, vs: vs + 1, above: f.above, below: f.below });
  });
  const under = lostUnderFills(styles, plotted);
  if (!jobs.length && !under.length) return [];
  return [{
    hooks: {
      drawAxes: (u: uPlot) => { // after the grid, before any curve: the fill lies under the lines and the numbers
        const { ctx, bbox } = u;
        ctx.save();
        ctx.beginPath();
        ctx.rect(bbox.left, bbox.top, bbox.width, bbox.height);
        ctx.clip();
        for (const si of under) paintUnder(u, si, styles?.[si - 1]?.step);
        for (const job of jobs) {
          const sa = u.series[job.own], sb = u.series[job.vs];
          if (!sa?.show || !sb?.show) continue;
          const [xs, ya, yb] = [u.data[0], u.data[job.own], u.data[job.vs]] as ArrayLike<Num>[];
          let pieces = crossBand(xs, ya, yb);
          if (pieces === null) pieces = xMonotone(xs, ya, yb) ? [] : rowBand(xs, ya, yb); // one block: uPlot's own band draws it, unless X goes back
          if (!pieces?.length) continue;
          const sy = sa.scale ?? "y";
          for (const [side, colour] of [[true, job.below], [false, job.above]] as const) {
            const mine = pieces.filter((q) => q.above === side);
            if (!mine.length) continue;
            ctx.beginPath(); // one path per colour: shared edges leave no seam
            for (const p of mine) {
              p.pts.forEach(([x, y], k) => {
                const px = u.valToPos(x, "x", true), py = u.valToPos(y, sy, true);
                if (k === 0) ctx.moveTo(px, py); else ctx.lineTo(px, py);
              });
              ctx.closePath();
            }
            ctx.fillStyle = colour;
            ctx.fill();
          }
        }
        ctx.restore();
      },
    },
  }];
}
