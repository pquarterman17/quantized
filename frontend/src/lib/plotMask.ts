// The exclusion mask of the plot payload (ORIGIN_GAP #50, #53): split out of ./plotdata (module-size pin), which
// re-exports it. Pure.

import type uPlot from "uplot";

import { mapColumn } from "./plotColumnOps";
import type { PlotPayload } from "./plotdata";
import type { DataStruct } from "./types";

/** Honor row exclusion (#50) + the local filter (#53) on the plot without
 *  changing the x length (so overlays/error-bars/waterfall stay aligned): null
 *  the `dropped` rows out of every data series so they aren't drawn. In "grey"
 *  mode also append a muted points-companion per series so the dropped points
 *  stay visible but de-emphasized. Identity when nothing is dropped. Applied to
 *  the raw fetched payload, BEFORE overlays are spliced on.
 *
 *  `hidden` (a subset of `dropped`: `rowstate.hiddenOnPlot`, the Data filter's "hide filtered rows on the plot") are
 *  drawn NOWHERE, not even as a companion: their x is blanked as well, so they range neither axis (the
 *  leading-gaps rule of `plotRowWindow`). With none given the result is byte for byte what it was. */
export function maskExcludedPayload(
  payload: PlotPayload,
  dropped: Set<number>,
  mode: "hide" | "grey",
  hidden?: ReadonlySet<number>,
): PlotPayload {
  if (dropped.size === 0 && !hidden?.size) return payload;
  const [x0, ...ys] = payload.data as (number | null)[][];
  const gone = hidden?.size ? hidden : null;
  const x = gone ? mapColumn(x0, (v, r) => (gone.has(r) ? null : v)) : x0;
  const out = (r: number): boolean => dropped.has(r) || !!gone?.has(r);
  const keptOnly = ys.map((col) => mapColumn(col, (v, r) => (out(r) ? null : v)));
  if (mode === "hide") return { ...payload, data: [x, ...keptOnly] as uPlot.AlignedData };
  // The companions are appended whenever rows are dropped, hidden or not (an all-blank one draws nothing): the canvas'
  // series count, which the export's overlay placement counts, never depends on `hidden`.
  const ghosts = ys.map((col) => mapColumn(col, (v, r) => (dropped.has(r) && !gone?.has(r) ? v : null)));
  return {
    ...payload,
    data: [x, ...keptOnly, ...ghosts] as uPlot.AlignedData,
    series: [
      ...payload.series,
      ...payload.series.map((s) => ({
        ...s,
        label: `${s.label} (excluded)`,
        kind: "points" as const,
        muted: true,
      })),
    ],
  };
}

/** A panel slice (`data` and the dataset row behind each of its rows) with the `hidden` rows blanked: no x, no values,
 *  so the panel draws nothing there and ranges no axis, whatever builds its payload (the encoded facet grid, which
 *  takes a slice's own columns). The slice itself when none of its rows is hidden. */
export function blankHidden<S extends { data: DataStruct; rows: readonly number[] }>(slice: S, hidden: ReadonlySet<number>): S {
  const gone = new Set(slice.rows.flatMap((r, j) => (hidden.has(r) ? [j] : [])));
  if (gone.size === 0) return slice;
  const { data } = slice;
  return {
    ...slice,
    data: {
      ...data,
      time: data.time.map((v, j) => (gone.has(j) ? Number.NaN : v)),
      values: data.values.map((row, j) => (gone.has(j) ? row.map(() => Number.NaN) : row)),
    },
  };
}
