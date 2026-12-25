// What the canvas draws for the fill baseline, the 100 % stack and the side-by-side bars (wave 52, `curve-fills`). Lazy (the marks
// chunk): `applyKinds` puts the path builders and `fillTo` on the series `buildSeriesDefs` made, `percentArgs` gives a share axis its
// 0 to 100 range and title. The data stay the true values (the cursor reads them); only the drawing is a share. Rules: `lib/barKinds.ts`.

import { recordBars } from "./uplotBars";
import type uPlot from "uplot";

import { PERCENT_LIM, PERCENT_TITLE, cleanFillBase, fillBottom, percentAxes, percentShare, sideGeometry, sideGroup, sideMembers, stackedAll } from "./barKinds";
import type { SeriesStyle } from "./seriesStyleTypes";
import { cleanBarValue } from "./barValues";
import type { DrawnBar, ValueSeries } from "./uplotBarValues";
import { resolveDrawColor } from "./contrastColor";
import { seriesColor } from "./seriesStyleCycle";
import { floatIsLow, floatLowColumn, shown, stackBase, stackedAreaPaths, stackedBelow, stackSignedOf } from "./uplotStack";
import type { SeriesColors } from "./uplotSeries";
import { orientPaths } from "./uplotOrient";

type Col = readonly (number | null | undefined)[];
type Scale = "linear" | "log" | "reciprocal";
const fin = (v: number | null | undefined): v is number => v != null && Number.isFinite(v);

/** The shortest gap between neighbouring X positions in the pixel run (the slot of a bar). */
function slotPx(u: uPlot, xs: ArrayLike<number | null | undefined>, i0: number, i1: number): number {
  const px: number[] = [];
  for (let i = i0; i <= i1; i++) if (fin(xs[i])) px.push(u.valToPos(xs[i] as number, "x", true));
  px.sort((a, b) => a - b);
  let gap = Infinity;
  for (let k = 1; k < px.length; k++) if (px[k] > px[k - 1]) gap = Math.min(gap, px[k] - px[k - 1]);
  return gap;
}

/** The slot of a side-by-side group: the shortest gap, or ONE X unit where the bars stand at a single X (a lone X has no gap): the export
 *  draws that (`calc.figure_bar_kinds.bar_slot`, `slot or 1.0`) and so does Origin (F-1803). Not finite on an axis that cannot place X + 1. */
export function sideSlotPx(u: uPlot, xs: ArrayLike<number | null | undefined>, slot: number): number {
  if (Number.isFinite(slot)) return slot;
  for (let i = 0; i < xs.length; i++) {
    const x = xs[i];
    if (fin(x)) return Math.abs(u.valToPos(x + 1, "x", true) - u.valToPos(x, "x", true)) || NaN;
  }
  return NaN;
}

/** Bars of a 100 % stack (`share`: `all` and `below` are stacked columns), bars side by side in their slot (`side`), or plain bars on the
 *  stacked columns `below` or from the low column `from` (a floating bar): the paths the eager builder draws, here only when the bars carry a
 *  value (`valued`), which records where each stands for `lib/uplotBarValues.ts`. */
interface KindOpts {
  share?: { all: number[]; below: number[] };
  side?: { styles: readonly (SeriesStyle | undefined)[]; members: number[] };
  below?: number[];
  signed?: boolean; // a signed stack (`uplotStack.stackSignedOf`): the base is the total on the value's own side of zero
  from?: number;
  valued?: { percent: boolean };
}
const barKind = (opts: KindOpts): uPlot.Series.PathBuilder =>
  (u, sidx, i0, i1) => {
    const xs = u.data[0];
    const scale = u.series[sidx].scale ?? "y";
    const run = slotPx(u, xs, i0, i1);
    const slot = Number.isFinite(run) ? run : slotPx(u, xs, 0, xs.length - 1); // a window that blanks rows leaves uPlot one visible index
    const turned = u.scales?.x?.ori === 1;
    // A curve hidden from the legend leaves its stack, its share and its group (the export is not sent it). A log axis cannot show 0: a plain stack.
    const sharing = !!opts.share && !isLog(u, scale);
    const under = shown(u, opts.share?.below ?? opts.below ?? []);
    const live = sharing ? { all: shown(u, opts.share!.all), below: under } : null;
    const place = opts.side && sideGroup(opts.side.styles, opts.side.members, opts.side.members.filter((j) => u.series[j + 1]?.show !== false), sidx - 1); // null: alone, a plain bar
    const span = place ? sideSlotPx(u, xs, slot) : slot;
    const g = place && Number.isFinite(span) ? sideGeometry(place.count, place.index, place.gap, place.share) : null;
    const width = g ? g.width * span : Number.isFinite(slot) ? slot * ((u.series[sidx] as { qzBarWidth?: number }).qzBarWidth ?? 0.6) : 12;
    const path = new Path2D();
    const drawn: DrawnBar[] = [];
    const boxes: number[][] = [];
    // uPlot's index window starts late when blanked rows leave null X in the data: a bar chart is short, so walk every row
    const [first, last] = xs.length <= 5000 ? [0, xs.length - 1] : [i0, i1];
    for (let i = first; i <= last; i++) {
      const x = xs[i];
      const y = u.data[sidx][i];
      if (x == null || y == null) continue;
      let from = 0;
      let to = y;
      let value = y;
      if (live) {
        const s = percentShare(u.data as unknown as Col[], live.all, live.below, sidx, i);
        if (!s) continue; // a share of nothing draws nothing
        [from, to] = s;
        value = opts.valued?.percent ? to - from : y;
      } else if (opts.from != null) {
        const low = u.data[opts.from]?.[i];
        if (!fin(low) || !fin(y)) continue; // a floating bar needs both ends
        [from, to, value] = [low, y, y - low]; // its label is its length
      } else {
        if (!Number.isFinite(y)) continue;
        from = under.length ? stackBase(u.data as never, under, i, opts.signed ? y : undefined) : 0;
        to = from + y;
      }
      const at = u.valToPos(x, "x", true) + (g ? (turned ? -g.offset : g.offset) * span : 0); // a turned plot: X runs UP the pixels, so the first bar stands lowest, as in Origin and the export
      const [a, b] = [u.valToPos(from, scale, true), u.valToPos(to, scale, true)];
      const [lo, len] = [Math.min(a, b), Math.abs(a - b)];
      const rect = turned ? [lo, at - width / 2, len, width] : [at - width / 2, lo, width, len];
      path.rect(rect[0], rect[1], rect[2], rect[3]);
      boxes.push(rect);
      if (opts.valued) drawn.push({ across: at, width, from: a, to: b, value });
    }
    if (opts.valued) (u.series[sidx] as ValueSeries).qzBars = drawn;
    recordBars(u, sidx, boxes);
    return { stroke: path, fill: path };
  };

/** A 100 % stacked area: the line at the share's top, the fill between the two shares; a row with no share breaks both. */
const areaShare = (all: number[], below: number[]): uPlot.Series.PathBuilder => {
  const shares = orientPaths(areaShareUpright(all, below)); // written upright; mirrored onto a turned plot
  const stacked = stackedAreaPaths(below); // the log fallback mirrors itself
  return (u, sidx, i0, i1) => (isLog(u, u.series[sidx].scale ?? "y") ? stacked : shares)(u, sidx, i0, i1);
};
const areaShareUpright = (all: number[], below: number[]): uPlot.Series.PathBuilder => (u, sidx, i0, i1) => {
  const scale = u.series[sidx].scale ?? "y";
  const [every, under] = [shown(u, all), shown(u, below)]; // a curve hidden from the legend leaves the stack and the share
  const stroke = new Path2D();
  const fill = new Path2D();
  let run: { x: number; top: number; low: number }[] = [];
  const flush = () => {
    run.forEach((p, k) => (k ? stroke.lineTo(p.x, p.top) : stroke.moveTo(p.x, p.top)));
    if (run.length > 1) {
      run.forEach((p, k) => (k ? fill.lineTo(p.x, p.top) : fill.moveTo(p.x, p.top)));
      for (let k = run.length - 1; k >= 0; k--) fill.lineTo(run[k].x, run[k].low);
      fill.closePath();
    }
    run = [];
  };
  for (let i = i0; i <= i1; i++) {
    const x = u.data[0][i];
    const s = x == null ? null : percentShare(u.data as unknown as Col[], every, under, sidx, i);
    if (!s) { flush(); continue; }
    run.push({ x: u.valToPos(x as number, "x", true), top: u.valToPos(s[1], scale, true), low: u.valToPos(s[0], scale, true) });
  }
  flush();
  return { stroke, fill };
};

const isLog = (u: uPlot, key: string): boolean => (u.scales[key]?.distr as number | undefined) === 3;
const axisOf = (series: readonly { axis?: number }[]): (number | undefined)[] => series.map((s) => s.axis);
const linear = (scales: readonly [Scale, Scale], axis: number): boolean => scales[axis] === "linear";

/** The shares of the axes that can show one: Y and Y2 on a linear scale (a log axis cannot show 0, and draws the stack plain). */
const shareAxes = (styles: readonly (SeriesStyle | undefined)[] | undefined, axes: readonly (number | undefined)[], scales: readonly [Scale, Scale]): Set<number> =>
  new Set([...percentAxes(styles, axes)].filter((a) => linear(scales, a)));

/** Put the baseline, the share paths and the side-by-side paths on `series` (index i + 1 is display series i). */
export function applyKinds(
  series: uPlot.Series[],
  payloadSeries: readonly { axis?: number }[],
  styles: readonly (SeriesStyle | undefined)[] | undefined,
  colors?: SeriesColors,
): void {
  if (!styles) return;
  const axes = axisOf(payloadSeries);
  const pct = percentAxes(styles, axes);
  styles.forEach((st, i) => {
    const def = series[i + 1];
    if (!st || !def) return;
    const axis = axes[i] ?? 0;
    const value = floatIsLow(styles, axes, i) || st.hist ? null : cleanBarValue(st); // the low end of a floating column draws nothing
    if (value) {
      // A hex colour is the author's, as typed (white on a dark bar is meant); a token is resolved and kept visible on the plot's background.
      // An imported label standing OUTSIDE its bar is on the page, not on a fill: Origin's black stays readable on a dark canvas.
      const onPage = value.origin?.position === "outside" && !!colors;
      const own = !value.color ? undefined : value.color.startsWith("#") ? (onPage ? resolveDrawColor(value.color, colors.isDarkBg, colors.inkColor) : value.color) : colors ? resolveDrawColor(seriesColor(i, { color: value.color }), colors.isDarkBg, colors.inkColor) : undefined;
      (def as ValueSeries).qzValue = { ...value, ink: own ?? colors?.inkColor ?? "#000" };
    }
    if (st.stack && pct.has(axis)) {
      const all = stackedAll(styles, axes, i);
      const below = stackedBelow(styles, axes, i);
      if (st.bars) def.paths = barKind({ share: { all, below }, valued: value ? { percent: value.percent } : undefined });
      else if (st.fill === "under") def.paths = areaShare(all, below);
    } else if (st.bars) {
      const members = st.stack ? null : sideMembers(styles, axes, i);
      if (members) {
        // its whiskers sit on its own bar, not on the slot's centre (`uplotErrorDraw.sideShift`)
        (def as { qzSideShift?: (u: uPlot) => number }).qzSideShift = (u) => {
          const place = sideGroup(styles, members, members.filter((j) => u.series[j + 1]?.show !== false), i);
          const slot = place ? sideSlotPx(u, u.data[0], slotPx(u, u.data[0], 0, u.data[0].length - 1)) : NaN;
          return place && Number.isFinite(slot) ? sideGeometry(place.count, place.index, place.gap, place.share).offset * slot : 0;
        };
      }
      if (members || value) {
        def.paths = barKind({
          side: members ? { styles, members } : undefined, below: stackedBelow(styles, axes, i), signed: stackSignedOf(st),
          from: floatLowColumn(styles, axes, i) ?? undefined, valued: value ? { percent: false } : undefined,
        });
      }
    } else if (st.fill === "under" && !st.stack) {
      const base = cleanFillBase(st.fillBase);
      if (base === undefined) return;
      def.fillTo = (u: uPlot, sidx: number) => {
        const sc = u.scales[u.series[sidx].scale ?? "y"];
        return fillBottom(base, (sc?.distr as number | undefined) === 3, sc?.min ?? 0).to;
      };
    }
  });
}

interface Shape {
  seriesStyles?: readonly (SeriesStyle | undefined)[];
  yScale: Scale;
  y2Scale?: Scale | null;
  yLim?: [number, number] | null;
  y2Lim?: [number, number] | null;
  yAxisLabel?: string | null;
  y2AxisLabel?: string | null;
}

/** `args` with a share axis' range and title: 0 to 100 unless the user typed a limit, titled as a share unless the user typed a title. */
export function percentArgs<A extends Shape>(args: A, payloadSeries: readonly { axis?: number }[]): A & Shape {
  const scales: [Scale, Scale] = [args.yScale, args.y2Scale ?? args.yScale];
  const on = shareAxes(args.seriesStyles, axisOf(payloadSeries), scales);
  if (!on.size) return args;
  const out: Shape = { ...args };
  if (on.has(0)) {
    out.yLim = args.yLim ?? PERCENT_LIM;
    if (!args.yAxisLabel?.trim()) out.yAxisLabel = PERCENT_TITLE;
  }
  if (on.has(1)) {
    out.y2Lim = args.y2Lim ?? PERCENT_LIM;
    if (!args.y2AxisLabel?.trim()) out.y2AxisLabel = PERCENT_TITLE;
  }
  return out as A & Shape;
}
