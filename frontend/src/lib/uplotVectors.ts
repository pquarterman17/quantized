// Vector curves on the canvas (plan item 55): an arrow from each (X, Y) point, XYXY to its end columns or XYAM from an angle and a
// magnitude. Lazy with the other marks (`marksImpl`), keyed by uPlot data-column index (1-based); the series itself draws nothing
// (`uplotSeries`). The head is the drawn arrow's own (`shapeDraw.drawHead`, shapes from `shapeHeads`), sized in points so it keeps its
// form on a log axis; a row with no X, Y or end draws nothing, and a hidden or excluded row has none (its payload value is null).
// Export twin: `calc/figure_vectors.py`; the ends of XYXY, and of XYAM in data space, widen the automatic range (`vectorReach`).
import type uPlot from "uplot";

import type { BarEnds } from "./uplotErrorRange";
import type { PlotPayload } from "./plotdata";
import type { SeriesStyle } from "./seriesStyleTypes";
import { drawHead } from "./shapeDraw";
import { seriesStrokeColor } from "./uplotDropLines";
import { dataArrow, readVectors, screenArrow, vectorFactor, type VectorLook } from "./vectorGeometry";
import { vectorRowColor, type VectorRowsStyle } from "./vectorRows";
import { plotRatio } from "./plotRatio";

/** Pixels in one point: heads and XYAM lengths are true points (96 dpi screen). */
export const PX_PER_PT = 96 / 72;
const ok = (v: number | null | undefined): v is number => v != null && Number.isFinite(v);

interface One { look: VectorLook; style: VectorRowsStyle }

/** The longest drawn magnitude (rows with an X and a Y), for an automatic factor; the export takes the same rows. */
function longestMagnitude(xs: ArrayLike<number | null>, ys: ArrayLike<number | null | undefined>, b: (number | null)[]): number {
  let m = 0;
  for (let i = 0; i < xs.length; i++) if (ok(xs[i]) && ok(ys[i]) && ok(b[i])) m = Math.max(m, Math.abs(b[i] as number));
  return m;
}

export function vectorPlugin(vecs: Map<number, One>): uPlot.Plugin {
  return {
    hooks: {
      draw: (u: uPlot) => {
        const { ctx } = u;
        const { left, top, width, height } = u.bbox;
        const xs = u.data[0] as ArrayLike<number | null>;
        const k = plotRatio(u);
        ctx.save();
        ctx.beginPath();
        ctx.rect(left, top, width, height);
        ctx.clip();
        for (const [col, { look, style }] of vecs) {
          const ys = u.data[col] as ArrayLike<number | null | undefined> | undefined;
          const rows = style.vecRows;
          if (!ys || !rows || u.series[col]?.show === false) continue;
          const own = seriesStrokeColor(u, col);
          const scale = u.series[col]?.scale ?? "y";
          const factor = look.form === "xyam" ? vectorFactor(look, longestMagnitude(xs, ys, rows.b)) : 1;
          const heads = { start: false, end: true, len: look.headLen * PX_PER_PT * k, wid: look.headWid * PX_PER_PT * k, open: look.open, ...(look.head === "tri" ? {} : { shape: look.head }) };
          for (let i = 0; i < xs.length; i++) {
            const [x, y, a, b] = [xs[i], ys[i], rows.a[i], rows.b[i]];
            if (!ok(x) || !ok(y) || !ok(a) || !ok(b)) continue;
            let seg: [[number, number], [number, number]] | null;
            if (look.form === "xyxy") seg = [[u.valToPos(x, "x", true), u.valToPos(y, scale, true)], [u.valToPos(a, "x", true), u.valToPos(b, scale, true)]];
            else if (look.space === "screen") seg = screenArrow([u.valToPos(x, "x", true), u.valToPos(y, scale, true)], a, b * factor, look.unit, look.anchor, PX_PER_PT * k);
            else {
              const d = dataArrow([x, y], a, b * (look.factor as number), look.unit, look.anchor);
              seg = d && [[u.valToPos(d[0][0], "x", true), u.valToPos(d[0][1], scale, true)], [u.valToPos(d[1][0], "x", true), u.valToPos(d[1][1], scale, true)]];
            }
            if (!seg || !seg.flat().every(Number.isFinite)) continue;
            const color = vectorRowColor(rows, look.cmap, i) ?? (look.colorBy != null ? null : own);
            if (!color) continue;
            ctx.setLineDash([]);
            ctx.strokeStyle = color;
            ctx.lineWidth = look.width * k;
            ctx.beginPath();
            ctx.moveTo(seg[0][0], seg[0][1]);
            ctx.lineTo(seg[1][0], seg[1][1]);
            ctx.stroke();
            drawHead(ctx, seg[1][0], seg[1][1], seg[0][0], seg[0][1], heads, color, look.width * k);
          }
        }
        ctx.restore();
      },
    },
  };
}

/** One plugin over every display series whose style draws vectors (`styles[i]` is uPlot column i + 1), or none. */
export function vectorPlugins(styles: readonly (SeriesStyle | undefined)[] | undefined): uPlot.Plugin[] {
  const vecs = new Map<number, One>();
  styles?.forEach((st, i) => {
    const look = st?.vectors ? readVectors(st) : null;
    if (look) vecs.set(i + 1, { look, style: st as VectorRowsStyle });
  });
  return vecs.size ? [vectorPlugin(vecs)] : [];
}

/** What the arrows bring into an AUTOMATIC range: their ends where they are in data units (XYXY, and XYAM in data space). An XYAM arrow in
 *  points has no end in data until the scale is known, so it brings none (the export agrees); the start points range the axes as ever. */
export function vectorReach(payload: PlotPayload, styles: readonly (SeriesStyle | undefined)[]): BarEnds[] {
  const xs = payload.data[0] as ArrayLike<number | null>;
  return payload.series.flatMap((s, i) => {
    const st = styles[i] as VectorRowsStyle | undefined;
    const look = st?.vectors ? readVectors(st) : null;
    const rows = st?.vecRows;
    if (!look || !rows || (look.form === "xyam" && look.space === "screen")) return [];
    const ys = payload.data[i + 1] as ArrayLike<number | null>;
    const ends: (number[] | null)[] = Array.from(xs, (x, r) => {
      if (!ok(x) || !ok(ys[r]) || !ok(rows.a[r]) || !ok(rows.b[r])) return null;
      if (look.form === "xyxy") return [rows.a[r] as number, rows.b[r] as number];
      const d = dataArrow([x, ys[r] as number], rows.a[r] as number, (rows.b[r] as number) * (look.factor as number), look.unit, look.anchor);
      return d ? [d[0][0], d[0][1], d[1][0], d[1][1]] : null;
    });
    const pick = (f: (e: number[]) => number[]) => ends.map((e) => (e ? f(e) : []));
    return [
      { series: i, on: "x" as const, rows: pick((e) => (e.length === 2 ? [e[0]] : [e[0], e[2]])) },
      { series: i, on: s.axis ?? 0, rows: pick((e) => (e.length === 2 ? [e[1]] : [e[1], e[3]])) },
    ];
  });
}
