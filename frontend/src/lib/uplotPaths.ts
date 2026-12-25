// Shared uPlot path builders, made once. They live in their own module (not
// uplotOpts.ts) because constructing them needs the uPlot *runtime* — the
// options builder keeps a type-only import so headless tests never pull in
// uPlot's matchMedia init. Stages pass these into buildOpts.
import uPlot from "uplot";

import { provideUplotRanges } from "./uplotErrorRange";
import { orientPaths } from "./uplotOrient";

// The error-bar autoscale hands its widened domain back to uPlot's own range
// rule (`lib/uplotErrorRange.ts`); this is the uPlot-runtime module that can.
provideUplotRanges(uPlot);

/** Step-after ("post") builder — the "Step" default-trace preference AND
 *  the Graph Builder "step" mark's default alignment (GAP_PLOTTYPES). uPlot's
 *  `align: 1` holds a point's Y value until the NEXT x, then jumps — see
 *  `types.ts`'s `StepMode` doc for why "post" is the right default. */
export const STEPPED_PATHS = uPlot.paths?.stepped?.({ align: 1 });

/** Step-before ("pre") builder — the GAP_PLOTTYPES "step" mark's `stepMode:
 *  "pre"` (uPlot `align: -1`): the jump happens immediately at each point's
 *  OWN x, then holds until the next. Sibling of `STEPPED_PATHS`, same reason
 *  for living here (needs the uPlot runtime). */
export const STEPPED_PATHS_PRE = uPlot.paths?.stepped?.({ align: -1 });

/** Step-mid builder — the GAP_PLOTTYPES "step" mark's `stepMode: "mid"`
 *  (matplotlib's `steps-mid`): the jump happens at the x-MIDPOINT between two
 *  consecutive points. uPlot's own `paths.stepped` only supports `align: 1 |
 *  -1` (post/pre) — there is no built-in mid, so this is a small hand-rolled
 *  builder using uPlot's PUBLIC pixel-mapping API (`u.valToPos`) rather than
 *  the internal `orient`/gap-clipping helpers `paths.stepped` uses (those
 *  aren't exported). A deliberate simplification that matches this app's
 *  charts, which are always plain x-horizontal/y-vertical (never a flipped/
 *  oriented axis) and don't need the internal helpers' dir-reversal support
 *  (`fullLine`'s wrap in uplotOpts.ts makes the same simplifying assumption).
 *  The shapes are the rows of `tests/fixtures/wire/step_runs.json`, which the
 *  export (`calc/figure_step.py`) is asserted against too: a RUN is a stretch
 *  of rows with a finite x and y (a log y axis also needs y > 0), it starts at
 *  its first point and ends at its last, and the midpoint is the DATA midpoint
 *  (so on a log x axis the jump is at the mean of the two x, as in the export).
 *  A null x/y breaks the segment (pen-up) — the same visible effect as uPlot's
 *  own gap handling, just without a dedicated gaps-clip Path2D. A fill under
 *  the line (`series.fill`) closes each run down to zero (the `fillTo` every fill-under series sets, lib/uplotFill.ts). */
export const STEPPED_MID_PATHS: uPlot.Series.PathBuilder = orientPaths((u, seriesIdx, idx0, idx1) => {
  const s = u.series[seriesIdx];
  const scaleKey = s.scale ?? "y";
  const dataX = u.data[0] as (number | null)[];
  const dataY = u.data[seriesIdx] as unknown as (number | null)[];
  const stroke = new Path2D();
  const fill = s.fill ? new Path2D() : null;
  const base = fill ? u.valToPos(0, scaleKey, true) : 0;
  let pen = false;
  let prevV = 0;
  let prevX = 0;
  let prevY = 0;
  let x0 = 0;
  const close = () => {
    if (!fill || !pen) return;
    fill.lineTo(prevX, base);
    fill.lineTo(x0, base);
    fill.closePath();
  };
  for (let i = idx0; i <= idx1; i++) {
    const xv = dataX[i];
    const yv = dataY[i];
    // A log y cannot place yv <= 0: a gap, as `lib/logGaps.ts` makes for uPlot's own builders.
    if (xv == null || yv == null || !Number.isFinite(xv) || !Number.isFinite(yv) || (yv <= 0 && (u.scales[scaleKey].distr as number) === 3)) {
      close();
      pen = false;
      continue;
    }
    const px = u.valToPos(xv, "x", true);
    const py = u.valToPos(yv, scaleKey, true);
    if (pen) {
      const midX = u.valToPos((prevV + xv) / 2, "x", true);
      for (const p of fill ? [stroke, fill] : [stroke]) {
        p.lineTo(midX, prevY);
        p.lineTo(midX, py);
        p.lineTo(px, py);
      }
    } else {
      stroke.moveTo(px, py);
      fill?.moveTo(px, py);
      x0 = px;
    }
    prevV = xv;
    prevX = px;
    prevY = py;
    pen = true;
  }
  close();
  return { stroke, fill, clip: null, band: null };
}); // written upright; `orientPaths` mirrors it onto a turned plot

/** Plain linear builder — wrapped by buildOpts to draw non-monotonic-x data
 *  (hysteresis loops) over the full acquisition order. */
export const LINEAR_PATHS = uPlot.paths?.linear?.();

/** Built-in circle marker builder — same non-monotonic-x purpose, for points. */
export const POINTS_PATHS = uPlot.paths?.points?.();

/** Every path builder `buildOpts` takes, in one spread: the linear and marker builders that draw non-monotonic x,
 *  and the three step builders (post / pre / mid) that draw a decoded step curve. A multi-panel cell passes the
 *  same set as the single plot, so a step layer draws steps in a panel too (falcon `fig_data`). */
export const PATH_BUILDER_OPTS = {
  linearPaths: LINEAR_PATHS,
  pointsPaths: POINTS_PATHS,
  steppedPaths: STEPPED_PATHS,
  steppedPathsPre: STEPPED_PATHS_PRE,
  steppedPathsMid: STEPPED_MID_PATHS,
};
