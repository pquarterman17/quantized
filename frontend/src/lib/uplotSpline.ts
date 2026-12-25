// The path builders of `SeriesStyle.connect` (gap audit 3, N6; plan item 55). Hand-rolled over
// `u.valToPos` like `STEPPED_MID_PATHS` (uplotPaths.ts) so they need no uPlot runtime and every caller
// of `buildSeriesDefs` gets them without a prop.
//
// Each strokes the curve of `lib/connectCurve.ts` (cached per data identity): the curve the export draws.
// Where the kind is refused (X not strictly monotonic for a spline / monotone curve, too many rows) it
// strokes the plain polyline over EVERY row in acquisition order instead: never resorted, never fitted.
// A null/NaN row breaks the line. The window `i0..i1` is ignored (the whole curve is drawn and the plot
// area clips it) because a curve between knots must not depend on the zoom.
//
// A fill under the series follows the SAME path (closed down to the zero line), as the export's fill
// under the dense curve does.

import type uPlot from "uplot";

import { connectDenseCached } from "./connectCurve";
import type { ConnectKind } from "./seriesStyleTypes";
import { orientPaths } from "./uplotOrient";

type Cell = number | null | undefined;

function connectPaths(kind: ConnectKind): uPlot.Series.PathBuilder {
  return orientPaths((u, seriesIdx) => { // written upright; mirrored onto a turned plot
    const s = u.series[seriesIdx];
    const scaleKey = s.scale ?? "y";
    const xs = u.data[0] as Cell[];
    const ys = u.data[seriesIdx] as unknown as Cell[];
    const dense = connectDenseCached(kind, xs, ys);
    const px: ArrayLike<Cell> = dense ? dense.x : xs;
    const py: ArrayLike<Cell> = dense ? dense.y : ys;
    const log = (u.scales[scaleKey]?.distr as number | undefined) === 3;
    const stroke = new Path2D();
    const fill = s.fill ? new Path2D() : null;
    const base = fill ? u.valToPos(0, scaleKey, true) : NaN; // the fill-under baseline (zero)
    let pen = false;
    let lastX = 0;
    const close = () => {
      if (fill && pen && Number.isFinite(base)) { fill.lineTo(lastX, base); fill.closePath(); }
    };
    for (let i = 0; i < px.length; i++) {
      const x = px[i];
      const y = py[i];
      if (x == null || y == null || !Number.isFinite(x) || !Number.isFinite(y) || (log && y <= 0)) {
        close();
        pen = false;
        continue;
      }
      const X = u.valToPos(x, "x", true);
      const Y = u.valToPos(y, scaleKey, true);
      if (pen) { stroke.lineTo(X, Y); fill?.lineTo(X, Y); }
      else { stroke.moveTo(X, Y); if (fill && Number.isFinite(base)) { fill.moveTo(X, base); fill.lineTo(X, Y); } }
      pen = true;
      lastX = X;
    }
    close();
    return { stroke, fill, clip: null, band: null };
  });
}

const PATHS: Record<ConnectKind, uPlot.Series.PathBuilder> = {
  spline: connectPaths("spline"), monotone: connectPaths("monotone"), bspline: connectPaths("bspline"),
  segments2: connectPaths("segments2"), segments3: connectPaths("segments3"),
};

export const SPLINE_PATHS = PATHS.spline;
/** The builder of `kind` (one per kind, so a series def keeps its identity across rebuilds). */
export const connectPathsOf = (kind: ConnectKind): uPlot.Series.PathBuilder => PATHS[kind];
