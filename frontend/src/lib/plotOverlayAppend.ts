// Appending an analysis overlay (fit, baseline, peaks, dy/dx) to the drawn payload: the guards (it belongs to the active
// dataset and aligns to the plotted x) and the series it adds. Moved out of lib/plotdata.ts, which composes them
// (`composeDisplayPayload`). An overlay follows the Y axis of the curve it was computed on (lib/overlayAxis.ts):
// `plotted` is the plotted channel list, parallel to the base series.

import type uPlot from "uplot";

import { fitOverlaySeries } from "./fitOverlaySeries";
import { overlayAxis } from "./overlayAxis";
import { peakOverlayEmpty } from "./peakOverlayEmpty";
import type { PlotPayload, PlotSeriesSpec } from "./plotdata";
import type { BaselineOverlay, FitOverlay, OverlayBinding, PeakOverlay } from "./types";

/** Align an overlay y-column to the plotted payload length. The payload may have
 *  been shortened by dropTrailingEmptyRows (which only trims the TAIL), while a
 *  fit/baseline/peak overlay is built at the dataset's full row count — so a
 *  longer overlay is a prefix of the plotted rows and is truncated to align.
 *  Returns null only when the overlay is strictly SHORTER than the plotted x (a
 *  genuine mismatch that can't be aligned). Without this, an overlay on any
 *  dataset with trailing empty rows (e.g. a sparse Hc2 worksheet) silently
 *  vanishes because its full length != the trimmed payload length.
 *  NOTE: this can only handle a TAIL trim (the prefix survives). A FRONT trim
 *  (corrections' `x_min` mask) leaves a different set of rows, which lengths
 *  alone can't detect — so those overlays are invalidated at the source, when
 *  the row count changes, by store/corrections.ts's clearOverlaysFor.
 *  P3.4: `decimated` payloads are a SPARSE, reduced row set (server-side
 *  min/max bucketing), not a prefix — so the `y.length > target` truncation
 *  above would silently mis-slice a full-length overlay onto the wrong rows.
 *  `usePlotPayload.ts`'s fetch effect is the primary guard (it keeps
 *  requesting full resolution while any overlay/selection/exclusion
 *  companion is active for the fetched dataset); this is the last-resort
 *  guard in case that ever drifts — refuse to align rather than mis-render. */
function alignOverlayY(
  y: (number | null)[],
  target: number,
  decimated = false,
): (number | null)[] | null {
  if (y.length === target) return y;
  if (decimated) return null;
  if (y.length > target) return y.slice(0, target);
  return null;
}

/** The overlay column as the plot draws it: a `dropped` row (excluded, or filtered out) is `undefined`, the cell a line is
 *  drawn ACROSS, as in the data's own series (lib/plotMask.ts); the overlay's own column, which the sheets and the cursor
 *  read, keeps its null there. */
function bridged(y: (number | null)[], dropped: ReadonlySet<number> | undefined, decimated?: boolean): (number | null)[] {
  if (!dropped?.size || decimated) return y; // a decimated payload's columns are not the dataset's rows
  return y.map((v, r) => (dropped.has(r) ? (undefined as unknown as null) : v));
}

/** Append a fit curve as an extra series, but only when the overlay belongs to
 *  the active dataset and can align to the plotted x. Otherwise return the
 *  payload unchanged — a genuinely mismatched fit silently drops out.
 *  `dropped`: the rows the plot leaves out; the fit curve is drawn across them. */
export function withFitOverlay(
  payload: PlotPayload,
  overlay: FitOverlay | null,
  activeId: string | null,
  plotted?: readonly number[],
  dropped?: ReadonlySet<number>,
): PlotPayload {
  if (!overlay || overlay.datasetId !== activeId) return payload;
  const row = alignOverlayY(overlay.y, payload.data[0].length, payload.decimated);
  if (row === null) return payload;
  const y = bridged(row, dropped, payload.decimated);
  const aligned = overlay.band?.map((e) => alignOverlayY(e.y, y.length, payload.decimated)) ?? [];
  const edges = aligned.includes(null) ? [] : aligned.map((e) => bridged(e!, dropped, payload.decimated)); // one unalignable edge drops the band
  return {
    ...payload,
    data: [...payload.data, y, ...edges] as uPlot.AlignedData,
    series: [...payload.series, ...fitOverlaySeries(overlay, edges.length, overlayAxis(payload.series, plotted, overlay.binding))],
  };
}

/** Append the differentiate gadget's dy/dx curve (#34), same guards as
 *  withFitOverlay. Drawn on the secondary (right) Y axis — a derivative's
 *  scale is usually wildly different from the plotted data's, and sharing the
 *  primary axis would squash one or the other. */
export function withDerivOverlay(
  payload: PlotPayload,
  overlay: FitOverlay | null,
  activeId: string | null,
): PlotPayload {
  return appendOverlay(payload, overlay, activeId, { label: "dy/dx", unit: "", axis: 1, overlay: true });
}

/** `overlay` appended as ONE series `spec` when it belongs to `activeId` and
 *  aligns to the plotted x (alignOverlayY); else `payload` unchanged. The
 *  shared body of the single-column overlays (dy/dx, baseline, peaks). */
function appendOverlay(
  payload: PlotPayload,
  overlay: { datasetId: string; y: (number | null)[]; binding?: OverlayBinding } | null,
  activeId: string | null,
  spec: PlotSeriesSpec,
  plotted?: readonly number[],
): PlotPayload {
  const y = overlay && overlay.datasetId === activeId
    ? alignOverlayY(overlay.y, payload.data[0].length, payload.decimated) : null;
  if (y === null) return payload;
  return {
    ...payload,
    data: [...payload.data, y] as uPlot.AlignedData,
    series: [...payload.series, { ...spec, ...(spec.axis === undefined && overlayAxis(payload.series, plotted, overlay?.binding)) }],
  };
}

/** Append an estimated baseline as an extra line series (same guards as
 *  withFitOverlay: must belong to the active dataset and align to the x). */
export function withBaselineOverlay(
  payload: PlotPayload,
  overlay: BaselineOverlay | null,
  activeId: string | null,
  plotted?: readonly number[],
): PlotPayload {
  return appendOverlay(payload, overlay, activeId, { label: "baseline", unit: "", overlay: true }, plotted);
}

/** Append peak markers as a points-only series (same guards as withFitOverlay). */
export function withPeakOverlay(
  payload: PlotPayload,
  overlay: PeakOverlay | null,
  activeId: string | null,
  plotted?: readonly number[],
): PlotPayload {
  // No peaks yet (empty marker column): no series, so no legend row either.
  const shown = overlay && !peakOverlayEmpty(overlay) ? overlay : null;
  return appendOverlay(payload, shown, activeId, { label: "peaks", unit: "", kind: "points", overlay: true }, plotted);
}

