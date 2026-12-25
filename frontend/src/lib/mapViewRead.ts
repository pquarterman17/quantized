// The half of lib/mapView.ts that only the map surfaces and the lazy readers
// call: the default view, its lookup and comparisons (bundle diet).

import type { HalfLim } from "./axisLim";
import type { MapAnnotation, MapSliceDef, MapViewMap, MapViewState } from "./mapView";

/** The untouched view. DEEPLY frozen — the arrays too, since `.slices.push(…)`
 *  is exactly the mutation a careless caller would reach for, and this object
 *  is handed out as the reset value, the absent-entry default and the value
 *  every unvisited map reads. */
export const DEFAULT_MAP_VIEW: MapViewState = Object.freeze({
  colormap: "viridis",
  logZ: false,
  colorLimits: null,
  slices: Object.freeze([] as MapSliceDef[]),
  annotations: Object.freeze([] as MapAnnotation[]),
}) as MapViewState;

/** True when this dataset's view records no decision. */
export function isDefaultMapView(v: MapViewState | undefined | null): boolean {
  if (!v) return true;
  return (
    v.colormap === DEFAULT_MAP_VIEW.colormap &&
    v.logZ === DEFAULT_MAP_VIEW.logZ &&
    v.colorLimits === null &&
    v.slices.length === 0 &&
    v.annotations.length === 0 &&
    !v.view3d &&
    !v.cellLabels &&
    !v.scaleBar &&
    !v.look
  );
}

/** The colormap names a `.dwk` may name. Kept as a string list rather than a
 *  value import of `lib/colormap`'s `COLORMAPS` because this module is EAGER
 *  (the live map store reaches it) and that import would drag the
 *  colour LUTs into the eager chunk. `lib/mapView.test.ts` pins it equal to
 *  `Object.keys(COLORMAPS)` so a fifth colormap cannot silently start
 *  reverting to viridis on reopen. */
export const COLORMAP_NAMES: readonly string[] = ["viridis", "magma", "gray", "rdbu"];

/** The view a map showing `datasetId` reads. An absent entry is the default —
 *  a pure lookup, never a write, which is what makes a second open map
 *  harmless. */
export function mapViewFor(
  m: MapViewMap | undefined | null,
  datasetId: string | null,
): MapViewState {
  if (!m || !datasetId) return DEFAULT_MAP_VIEW;
  return m[datasetId] ?? DEFAULT_MAP_VIEW;
}

/** True when the two [lo, hi] pairs say the same thing. Exported for the
 *  store's no-op guard on `setMapColorLimits` (a fresh array with the same two
 *  numbers is not a change). */
export function sameColorLimits(
  a: HalfLim | null,
  b: HalfLim | null,
): boolean {
  if (a === b) return true;
  return a !== null && b !== null && a[0] === b[0] && a[1] === b[1];
}
