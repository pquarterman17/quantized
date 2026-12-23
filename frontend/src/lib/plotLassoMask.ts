// The Lasso Mask tool's commit (gap audit 4 G19): the rows a released lasso
// encloses (`lib/plotPointMask.lassoRows`, traced through the payload's row
// map on a reduced plot, refused when that cannot be done exactly) become
// masked -- or, with Shift, unmasked -- in ONE `setRowsExcluded`, so one undo
// step. (The Pick tool's click has its own channel: lib/pickPointAt.ts.) Loaded on demand from `Stage/usePlotStageActions.ts`.

import "../store/moreActionsWarm";
import type uPlot from "uplot";

import { toast } from "../store/toasts";
import { useApp } from "../store/useApp";
import type { PlotPayload } from "./plotdata";
export { pickAt } from "./pickPointAt";
import { lassoRows, type Polygon } from "./plotPointMask";
import { yScaleKey } from "./multiYModel";
import { excludedSet } from "./rowstate";
import { dataToPx } from "./uplotPointerPx";
import type { Dataset } from "./types";
import { plotRatio } from "./plotRatio";

/** Mask (or unmask) what `poly` (css px over `u`'s plotting area) encloses. */
export function lassoMask(u: uPlot, payload: PlotPayload, plotted: readonly number[], ds: Dataset, poly: Polygon, unmask: boolean): void {
  if (poly.length < 3) return; // an outline needs 3 vertices; a click is the Pick tool's, not ours
  // Only a point drawn inside the plotting area can be hit.
  const pr = plotRatio(u);
  const w = u.bbox.width / pr;
  const h = u.bbox.height / pr;
  const toPx = (x: number, y: number, axis: number): [number, number] | null => {
    const p = dataToPx(u, x, y, yScaleKey(axis)); // a turned plot: X is the vertical position
    return p[0] >= 0 && p[0] <= w && p[1] >= 0 && p[1] <= h ? p : null;
  };
  const got = lassoRows(payload, plotted, ds, useApp.getState().xKey, poly, toPx, useApp.getState().rowRange);
  if ("refused" in got) {
    toast(`couldn't mask those points: ${got.refused}`, "danger");
    return;
  }
  const excluded = excludedSet(ds);
  const changed = got.rows.filter((r) => excluded.has(r) === unmask);
  if (changed.length === 0) {
    toast(got.rows.length ? `those points are already ${unmask ? "unmasked" : "masked"}` : "no points inside the lasso", "ok");
    return;
  }
  const hit = new Set(got.rows);
  const next = unmask ? [...excluded].filter((r) => !hit.has(r)) : [...excluded, ...changed];
  useApp.getState().setRowsExcluded(ds.id, next.sort((a, b) => a - b));
  toast(`${unmask ? "unmasked" : "masked"} ${changed.length} point${changed.length === 1 ? "" : "s"} (undo restores them)`, "ok");
}
