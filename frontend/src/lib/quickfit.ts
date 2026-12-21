// Quick-fit gadget (gap #33) — pure model list + row/x,y selection over an ROI
// intersected with the active dataset's analysis view (guard #11: excluded and
// filtered rows are dropped BEFORE the ROI clip, the same rows the plot itself
// hides/greys — see lib/rowstate). No React / store / uPlot imports here, so
// this is unit-tested standalone like lib/mapcuts.
//
// Generalized for the ROI gadget family (gap #34): `selectRoiRows` is the
// shared row-selection helper for every region-based gadget mode (fit /
// integrate / stats / differentiate / fft), not just the fit path — the ROI
// band + row math is identical across modes, only what's computed FROM the
// selected rows differs (see the store's `runGadget*` actions).

import { analysisCurveRowsGate } from "./curveRowsGate";
import type { CurveRowsInput } from "./curveRows";
import { ownXKey } from "./perSeriesX";
import { curvePointRows } from "./measuredRows";
import { fitCandidateChannels } from "./fitChannels";
import { activeRowIndices, analysisData, droppedRows } from "./rowstate";
import type { CalcResult, Dataset, FitSpec, OverlayBinding } from "./types";

/** The gadget's dispatch modes, in the order the chip's picker presents them.
 *  "fit" is the original #33 behavior; the rest are #34. "cursors" doesn't use
 *  the ROI band at all — see the store's `gadgetCursors` field. The curve
 *  measurements (intersect / levelcrossing / interpolate / risetime) come last: the others
 *  ride the ROI band, interpolate rides the cursors. */
export const GADGET_MODES = [
  "fit", "integrate", "stats", "differentiate", "fft", "cursors", "intersect", "levelcrossing", "interpolate", "risetime",
] as const;
export type GadgetMode = (typeof GADGET_MODES)[number];

/** The curated model choices offered by the gadget — a small, fast subset of
 *  the full /api/fitting/models registry (the Curve Fit workshop exposes the
 *  rest). "Exponential Decay" is the registered backend name behind the
 *  gadget's "Exponential" pick (there is no bare "Exponential" model). */
export const QUICK_FIT_MODELS = ["Linear", "Gaussian", "Exponential Decay"] as const;

export interface RoiRowSelection {
  x: number[];
  y: number[];
  /** Original dataset row indices, 1:1 with x/y — feeds rowstate.expandToFull
   *  to realign the fit result with the full-length plot x. */
  rows: number[];
}

/** The dataset's analysis-view rows (#50 excluded ∪ #53 filtered pruned, via
 *  rowstate.analysisData) whose x -- column `xCol`, null = the time column --
 *  falls in [lo, hi] AND whose y on channel `col` is finite. Endpoints may be given in either order. Empty
 *  selection when nothing qualifies (no active dataset, no ROI, no channel, or
 *  nothing in range). */
export function selectRoiRows(
  active: Dataset | null,
  roi: readonly [number, number] | null,
  col: number | null,
  xCol: number | null,
  curveRows: CurveRowsInput = null,
): RoiRowSelection {
  const empty: RoiRowSelection = { x: [], y: [], rows: [] };
  if (!active || !roi || col == null) return empty;
  const ad = analysisData(active);
  if (!ad) return empty;
  const n = active.data.time.length;
  const kept = activeRowIndices(n, droppedRows(active));
  // A limited curve (lib/curveRows.ts): the gadget reads the rows the plot draws for it, nothing else (and none when they are past the end).
  const curve = analysisCurveRowsGate(curveRows, active.id, [col], n);
  if (curve.refusal) return empty;
  // A SIMS element with its own depths: only its measured rows are points (lib/measuredRows.curvePointRows), as the SIMS window reads it.
  const points = curvePointRows(active.data, [xCol, col]);
  if (points.refusal) return empty;
  const lo = Math.min(roi[0], roi[1]);
  const hi = Math.max(roi[0], roi[1]);
  const x: number[] = [];
  const y: number[] = [];
  const rows: number[] = [];
  for (let i = 0; i < ad.time.length; i++) {
    const xv = xCol === null ? ad.time[i] : ad.values[i]?.[xCol];
    const yv = ad.values[i]?.[col];
    if (xv == null || !Number.isFinite(xv) || xv < lo || xv > hi) continue;
    if (yv == null || !Number.isFinite(yv)) continue;
    if (curve.span && !curve.span.has(kept[i] ?? i)) continue;
    if (points.mask && !points.mask[kept[i] ?? i]) continue;
    x.push(xv);
    y.push(yv);
    rows.push(kept[i] ?? i);
  }
  return { x, y, rows };
}

/** The raw dataset channel of the first VISIBLE plotted series — the column
 *  the gadget fits, mirroring the "topmost visible trace" convention already
 *  used by the ∫/∩ region tools (uplotRegionTools.firstVisibleCol), but
 *  computed from the store's own plotted-channel + hidden-channel bookkeeping
 *  rather than a live uPlot instance. Null when nothing is plotted. */
export function firstVisiblePlottedChannel(
  plotted: readonly number[],
  isHidden: (channel: number) => boolean,
): number | null {
  for (const c of plotted) {
    if (!isHidden(c)) return c;
  }
  return plotted.length > 0 ? plotted[0] : null;
}

/** The curve every ROI gadget mode reads: the first visible plotted channel
 *  and the X it is DRAWN against -- its own X on a T1,R1,T2,R2 sheet (R2 ->
 *  T2, lib/perSeriesX `ownXKey`), else the plot's X. The ROI band is in that
 *  X's units, so the rows are clipped on it, and a gadget overlay records it
 *  as its binding (lib/overlayPlacement.ts). Null when nothing is plotted. */
export function gadgetCurve(
  ds: Dataset,
  view: { xKey: number | null; yKeys: number[] | null; seriesOrder: number[] | null; hiddenChannels: readonly number[] },
): OverlayBinding | null {
  const plotted = fitCandidateChannels(ds, view.xKey, view.yKeys, view.seriesOrder);
  const yKey = firstVisiblePlottedChannel(plotted, (c) => view.hiddenChannels.includes(c));
  return yKey === null ? null : { yKey, xKey: ownXKey(ds, view.xKey, yKey) };
}

/** Build a durable fit recipe (audit P1 #3) for a quick-fit gadget commit. The
 *  gadget fits one curve over the ROI -- `curve`, the one the result came
 *  from (else the live `gadgetCurve`: first VISIBLE channel, on its OWN X) --
 *  so the spec records THAT `yKey` + `xKey` (and a `params`/`exitFlag`
 *  snapshot) so a recompute reproduces the same channels rather than
 *  `time`/`values[0]`. Mirrors curvefit's `fitSpecFrom`. */
export function qfitSpec(
  ds: Dataset,
  view: {
    xKey: number | null;
    yKeys: number[] | null;
    seriesOrder: number[] | null;
    hiddenChannels: number[];
  },
  model: string,
  result: CalcResult | null,
  fitted?: OverlayBinding | null,
): FitSpec {
  const curve = fitted ?? gadgetCurve(ds, view);
  // `curve.xKey === null` is the TIME column, not "unknown": never `??` it to the plot's X.
  const spec: FitSpec = { model, xKey: curve ? curve.xKey : view.xKey, yKey: curve ? curve.yKey : 0 };
  const params = result?.params;
  if (Array.isArray(params) && params.every((v) => typeof v === "number")) {
    spec.params = params as number[];
  }
  if (typeof result?.exitFlag === "number") spec.exitFlag = result.exitFlag;
  return spec;
}
