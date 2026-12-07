// The DURABLE 2-D map view: what the Map stage shows about a map that is a
// user DECISION rather than a re-derivable render detail — the colour
// limits, the colour scale (linear/log), the colormap, the H/V/segment slice
// definitions with their linked positions, and the free text annotations
// placed on the map (PRIMARY_SOFTWARE_AUDIT_PLAN P2.8's "Preserve existing
// H/V/segment slices and link positions" + "Persist color limits/scale/map/
// slices/annotations").
//
// Pure types + sanitizer only — the zustand slice that owns the live value
// lives in `store/mapView.ts`, exactly the `lib/roi.ts` / `store/rois.ts`
// division this map subsystem already uses. The save-only copier lives in
// `lib/mapViewSerialize.ts`; the sanitizer stays here because workspace load
// and the live store both need it, without importing a store slice's actions.
//
// ONE VIEW PER DATASET (P2.8 review round 2, 2026-09-17). The first cut of
// this module held ONE app-wide record carrying its own `datasetId`, rebound
// by every mounted map through a `bindMapView` action. `MapStage` is mounted
// in the Stage Map tab AND in every `kind:"map"` document window at the same
// time (components/windows/DocumentWindow.tsx), so opening a second map
// silently DESTROYED the first one's slices, colour limits and annotations —
// and the rebind recorded no history, so it could not be undone. The record
// is therefore keyed by dataset id (`MapViewMap`): each map reads its own
// entry, an absent entry IS `DEFAULT_MAP_VIEW`, and merely opening a map
// writes nothing at all. The drop-on-switch rule is gone with it — it was a
// consequence of sharing one record, not a decision. A dataset REMOVAL still
// drops that dataset's entry (store/removeDatasets.ts).
//
// WHAT IS NOT HERE, deliberately:
//   - `mapMethod`/`mapRes`/`contour*` (store/useApp.ts). Those are REGRID
//     inputs: change one and the payload is recomputed from the dataset.
//     They are app-wide render settings with their own HISTORY_EXCLUDED
//     entries ("view setting outside PlotView"), and P2.8's box names the
//     colour/slice/annotation state, not them.
//   - `mapRoi`/`mapRuler`/`mapSector` (store/rois.ts). Those are the
//     in-progress box/ruler/wedge geometry — working scratch that carries no
//     identity, deliberately outside both `.dwk` and undo (see that file's
//     header). A slice def here is the opposite: it is COMMITTED (the user
//     took the cut), it has an id, and its position is the thing P2.8 asks
//     to preserve.
//
// EVERYTHING here is in the map's own DATA coordinates (the displayed x/y
// axes' units), never canvas pixels — a slice must land on the same physical
// place after a regrid to a different resolution, after a colour-limit
// change, and after the dataset is re-activated, and pixels survive none of
// those. `components/Stage/MapSliceOverlay.tsx` projects them through the
// SAME `mapRender.dataToPx` the canvas paints with.

import type { HalfLim } from "./axisLim";
import type { ColormapName } from "./colormap";
import type { CutSpace } from "./mapcuts";
import type { CellLabelOptions } from "./cellLabelOptions";
import type { MapScaleBar } from "./mapScaleBarOptions";
import type { MapLook } from "./mapLook";
import type { Map3dView } from "./mapView3d";

/** Which of the map's two axes a slice is fixed on. `h` holds y and sweeps x,
 *  `v` holds x and sweeps y, `seg` is a free line between two picked points —
 *  the same three the cut toolbar arms (`lib/mapcuts.ts`'s `CutMode` minus
 *  its `"off"` idle state). */
export type MapSliceKind = "h" | "v" | "seg";

/** One committed H/V/segment slice, in map DATA coordinates.
 *
 *  `a` is the LINK POSITION: for `h`/`v` it is the point the user clicked
 *  (both components kept, not just the held one — the unheld component is
 *  what lets the overlay label the slice where it was taken, and what a
 *  future "re-run this cut" reuses verbatim). For `seg` it is the drag's
 *  start and `b` its end.
 *
 *  `width` and `space` are frozen from the cut that produced the slice so the
 *  definition is self-describing: the same line means different things in
 *  angular vs reciprocal space (see MapToolbar's `cutWidthTooltip`). */
export interface MapSliceDef {
  id: string;
  kind: MapSliceKind;
  a: { x: number; y: number };
  /** Segment end point. Absent (and ignored) for `h`/`v`. */
  b?: { x: number; y: number };
  width: number;
  space: CutSpace;
}

/** A text label pinned to a map data coordinate. Same shape as the 1-D
 *  plot's `Annotation` (lib/plotview.ts) minus the plot-only styling — a map
 *  annotation is placed by double-clicking the canvas and carries where, what,
 *  and which axis space it was placed in.
 *
 *  `space` is the same guard `MapSliceDef` carries: an RSM can be shown in
 *  angular (2θ/ω) OR reciprocal (Qx/Qz) axes, and switching between them is
 *  NOT a dataset change, so without it a label typed at 2θ = 32 would be
 *  redrawn at Qx = 32. `null` means "a plain map" (no RSM cut space), which is
 *  what the overlay matches such a map against.
 *
 *  RESIDUAL, recorded rather than papered over: on a plain (`space: null`) map
 *  the x/y CHANNEL PICKS can still be changed from the toolbar without any of
 *  this noticing, so a label placed against one channel pair is redrawn
 *  against the next. The RSM angular⇄Q toggle is the one axis swap the product
 *  actually ships as a toggle, and it is the one this guards. */
export interface MapAnnotation {
  id: string;
  x: number;
  y: number;
  text: string;
  space: CutSpace | null;
}

/** ONE dataset's durable map view. The dataset id is the KEY in `MapViewMap`,
 *  never a field here: a record that carries its own binding can describe only
 *  one map at a time, which is exactly the defect this replaced. */
export interface MapViewState {
  colormap: ColormapName;
  logZ: boolean;
  /** Explicit [lo, hi] colour limits, or null for "auto" (the payload's own
   *  finite z extent, which is what the canvas used before P2.8). Either side
   *  may be null: auto for that side only (half-open, `lib/axisLim.ts`). */
  colorLimits: HalfLim | null;
  slices: MapSliceDef[];
  annotations: MapAnnotation[];
  /** Static 3-D view (surface / scatter / waterfall) shown instead of the 2-D
   *  canvas; absent = the 2-D map. See `lib/mapView3d.ts`. */
  view3d?: Map3dView;
  /** Print each cell's value on the map (`lib/cellLabels.ts`); absent = off. */
  cellLabels?: CellLabelOptions;
  /** A scale bar in the map's X data units (`lib/mapScaleBar.ts`); absent = none. */
  scaleBar?: MapScaleBar;
  /** Palette extras and the colour bar's look (`lib/mapLook.ts`); absent = the map as it was drawn before. */
  look?: MapLook;
}

/** Every dataset's map view, keyed by dataset id. An ABSENT key is not a
 *  missing view — it IS `DEFAULT_MAP_VIEW` (see `mapViewFor`), which is what
 *  makes opening a map a read rather than a write. An entry that is EQUAL to
 *  the default (edited back to it) costs the saved document nothing either:
 *  `mapViewSerialize.ts` judges defaults by value. */
export type MapViewMap = Readonly<Record<string, MapViewState>>;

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

/** The untouched record: no dataset has a view yet. */
export const EMPTY_MAP_VIEWS: MapViewMap = Object.freeze({});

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
