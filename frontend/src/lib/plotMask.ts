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
  if (dropped.size === 0) return payload;
  const [x0, ...ys] = payload.data as (number | null)[][];
  // A hidden row keeps its x between the first and last row that stays (its y is `undefined`, so the line joins across it, as the
  // export does); outside them its x goes, so it ranges no axis.
  let first = -1;
  let last = -1;
  if (hidden?.size) x0.forEach((_v, r) => { if (!hidden.has(r)) { if (first < 0) first = r; last = r; } });
  const x = hidden?.size ? mapColumn(x0, (v, r) => (hidden.has(r) && (r < first || r > last) ? null : v)) : x0;
  // A dropped row (excluded, or dropped by the filter) is `undefined`, not `null`: uPlot draws a line ACROSS it and breaks only at a
  // missing cell (`null`), which is what the export does with the pruned row (matplotlib never sees it). One picture on both sides.
  const keptOnly = ys.map((col) => mapColumn(col, (v, r) => (dropped.has(r) ? (undefined as unknown as null) : v)));
  // No companion when every dropped row is hidden (a blank one would still stand in the legend); the export's overlay placement
  // counts the canvas' series the same way (`lib/figureSpecOverlays`, `hiddenOnPlot`).
  if (mode === "hide" || (hidden?.size && ![...dropped].some((r) => !hidden.has(r)))) return { ...payload, data: [x, ...keptOnly] as uPlot.AlignedData };
  const ghosts = ys.map((col) => mapColumn(col, (v, r) => (dropped.has(r) && !hidden?.has(r) ? v : null)));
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
