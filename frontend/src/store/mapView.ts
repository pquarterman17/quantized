// The durable 2-D map view slice (PRIMARY_SOFTWARE_AUDIT_PLAN P2.8 —
// "Preserve existing H/V/segment slices and link positions" + "Persist color
// limits/scale/map/slices/annotations").
//
// Composed into the ONE `useApp` store instance through `store/rois.ts`'s own
// creator (`createRoisSlice` spreads `createMapViewSlice(set, get)` and
// `RoisSlice extends MapViewSlice`), NOT through a fourth spread of its own in
// `store/useApp.ts`. Two reasons, in order:
//   1. `store/useApp.ts` sits EXACTLY at its store-size pin (2012 lines,
//      architecture.test.ts's STORE_PINS, ratchet-down only) with zero
//      headroom, and that pin is the whole reason `store/rois.ts` exists at
//      all — read its header. A new import line + extends entry + spread line
//      there would have to be funded by an extraction unrelated to this work.
//   2. It is where the reader already looks: `rois.ts` owns `rsmPeaks`
//      ("markers on the 2D map") for the same cohesion reason, and the box /
//      ruler / sector geometry this view's slices sit beside.
// Nesting is a composition detail only — `useApp((s) => s.mapViews)` and
// `useApp.getState().setMapColorLimits(id, …)` work exactly as for any other
// field, because the composed `AppState` is flat.
//
// WHAT THIS MODULE OWNS: the `mapViews` field (lib/mapView.ts's `MapViewMap`,
// ONE entry per dataset) and every writer of it — the colormap, the linear/log
// colour scale, the explicit colour limits, the committed H/V/segment slice
// definitions and the map annotations.
//
// EVERY WRITER TAKES A DATASET ID (P2.8 review round 2). `MapStage` is mounted
// in the Stage Map tab AND in every `kind:"map"` document window at once, so a
// single shared record meant the second map destroyed the first one's slices,
// limits and annotations the moment it opened — silently, and outside undo
// because the rebind that did it recorded no history. There is no `bindMapView`
// any more: a map READS `mapViewFor(state.mapViews, itsDatasetId)`, which is a
// pure lookup, so opening a map cannot change anything, cannot dirty the
// project and cannot schedule an autosave.
//
// UNDO: every writer records an undo entry, and `mapViews` is a named field of
// `HistorySnapshot` (store/historySnapshot.ts) so Ctrl+Z actually restores it
// — the `savedRois` omission that file's header warns about, avoided by wiring
// both halves in the same commit. A writer whose value does not actually
// change records NOTHING (no history entry, no new object identity, so no
// dirty flag and no autosave): `removeMapSlice`/`removeMapAnnotation` already
// guarded their no-op, and the view writers now do too.
//
// A dataset REMOVAL drops that dataset's entry — in `store/removeDatasets.ts`,
// the one shared removal patch (so `deleteWorkbook` and the history scrub get
// it for free), not here.

import {
  EMPTY_MAP_VIEWS,
  sanitizeMapViews,
  type MapAnnotation,
  type MapSliceDef,
  type MapViewMap,
  type MapViewState,
} from "../lib/mapView";
import type { Map3dView } from "../lib/mapView3d";
import type { HalfLim } from "../lib/axisLim";
import type { CellLabelOptions } from "../lib/cellLabelOptions";
import type { ColormapName } from "../lib/colormap";
import type { CutSpace } from "../lib/mapcuts";
import { moreActions } from "./moreActionsLazy";
import type { AppState } from "./useApp";

type SliceSet = (partial: Partial<AppState> | ((s: AppState) => Partial<AppState>)) => void;
type SliceGet = () => AppState;

export interface MapViewSlice {
  /** See lib/mapView.ts. ONE entry per dataset id; an absent entry IS
   *  `DEFAULT_MAP_VIEW`, so two simultaneously-open map windows on different
   *  datasets cannot touch each other's state. (The gridding/contour settings
   *  are still app-wide — `MapStage`'s own documented v1 wart — but those are
   *  regrid inputs, not the data-dependent state P2.8 asks to preserve.) */
  mapViews: MapViewMap;

  setMapColormap: (datasetId: string | null, colormap: ColormapName) => void;
  /** The colour SCALE: true = log. */
  setMapLogZ: (datasetId: string | null, logZ: boolean) => void;
  /** Explicit [lo, hi] (a null side = auto for that side); null restores
   *  auto (the payload's own z extent). */
  setMapColorLimits: (datasetId: string | null, colorLimits: HalfLim | null) => void;

  /** The static 3-D view (lib/mapView3d.ts); undefined returns to the 2-D map. */
  setMapView3d: (datasetId: string | null, view3d: Map3dView | undefined) => void;

  /** Cell-value labels on the heatmap (lib/cellLabels.ts); undefined turns them off. */
  setMapCellLabels: (datasetId: string | null, cellLabels: CellLabelOptions | undefined) => void;

  /** Record a committed H/V/segment slice at its linked position. Returns the
   *  new id, or null when there is no dataset to record it against. The caller
   *  passes everything but the id — see `MapSliceDef`. */
  addMapSlice: (datasetId: string | null, def: Omit<MapSliceDef, "id">) => string | null;
  removeMapSlice: (datasetId: string | null, id: string) => void;

  /** Pin a text label at a map data coordinate, in the axis space the map is
   *  currently showing (null on a plain, non-RSM map). Returns the new id. */
  addMapAnnotation: (
    datasetId: string | null,
    x: number,
    y: number,
    text: string,
    space: CutSpace | null,
  ) => string | null;
  removeMapAnnotation: (datasetId: string | null, id: string) => void;

  /** TRANSIENT, per dataset id: the [lo, hi] that dataset's map is ACTUALLY
   *  painting right now (null = nothing paintable). Reported by the renderer
   *  (`components/Stage/useMapPaint.ts`), read by the Inspector's colour-limit
   *  row so it can say what the map is doing when `effectiveColorLimits`
   *  replaces the stored pair — in log mode a non-positive `lo` is raised to
   *  the grid's smallest positive cell, and an unusable pair falls back to the
   *  auto extent, which the fields used to contradict silently (P2.8 review
   *  round 3, finding 2).
   *
   *  NOT persisted (no `.dwk` field, no autosave trigger), NOT undoable (no
   *  `HistorySnapshot` field — it has its own `HISTORY_EXCLUDED` entry), and
   *  deliberately NOT pruned by `removeDatasetsPatch`: that patch also rewrites
   *  history SNAPSHOTS, which carry no `mapPaintedLimits` at all, so reading
   *  the field there would be reading `undefined`. A stale entry for a removed
   *  dataset is unreachable — every reader looks up a LIVE dataset's id — and
   *  is overwritten the next time a map for that id paints. */
  mapPaintedLimits: Readonly<Record<string, readonly [number, number] | null>>;
  /** Renderer → store. A no-op when the pair is unchanged, so a repaint that
   *  changes nothing causes no store update and no re-render. Called ONLY by
   *  the one `MapStage` instance `useMapPaint.ts` marks `reportToStore`
   *  (the Stage tab, never a `kind:"map"` document window — review round 7,
   *  finding 1: the slot is per DATASET, and only one open instance per
   *  dataset may claim it without two windows fighting over it). */
  reportMapPaintedLimits: (datasetId: string | null, painted: [number, number] | null) => void;
  /** Drop a dataset's entry entirely (review round 7, finding 4) — called on
   *  unmount of the reporting instance, so a closed-then-reopened map does
   *  not go on showing a PREVIOUS mount's painted pair until its first fresh
   *  repaint lands. Distinct from reporting `null` (which means "painted,
   *  and nothing was paintable"): an absent entry means "nothing has painted
   *  since this dataset's map was last open", the same meaning a dataset that
   *  has never been mapped at all already has. A no-op when there is no
   *  entry to drop, for the same no-churn reason `reportMapPaintedLimits`
   *  guards an unchanged pair. */
  clearMapPaintedLimits: (datasetId: string | null) => void;
}

export function createMapViewSlice(set: SliceSet, get: SliceGet): MapViewSlice {
  // Slice 39: every writer only lazy chunks call runs from store/mapViewRun.ts.
  const lz = moreActions(set, get);
  return {
    mapViews: EMPTY_MAP_VIEWS,
    mapPaintedLimits: {},

    reportMapPaintedLimits: lz.reportMapPaintedLimits,
    clearMapPaintedLimits: lz.clearMapPaintedLimits,

    setMapColormap: lz.setMapColormap,
    setMapLogZ: lz.setMapLogZ,
    // Unlike `setXLim`/`setYLim` (store/plotViewSettings.ts), which record NO
    // undo entry because a wheel-zoom fires them continuously, the map's
    // colour limits have exactly one entry point — two typed fields committed
    // on blur/Enter (components/Inspector/MapColorLimits.tsx) — so one gesture
    // is one entry and undo stays useful rather than noisy.
    setMapColorLimits: lz.setMapColorLimits,

    setMapView3d: lz.setMapView3d,

    setMapCellLabels: lz.setMapCellLabels,

    addMapSlice: lz.addMapSlice,
    removeMapSlice: lz.removeMapSlice,

    addMapAnnotation: lz.addMapAnnotation,
    removeMapAnnotation: lz.removeMapAnnotation,
  };
}

/** `.dwk` READ hook — `store/workspaceHydration.ts`'s `loadWorkspace` (P4.1's
 *  fourth domain) restores the map views through this ONE call (re-exported
 *  by `store/rois.ts`, which useApp.ts's store-size pin made the cheaper
 *  import path when this was still inline there; see this file's header).
 *
 *  An absent field (every pre-P2.8 `.dwk`) and a malformed one both give the
 *  empty record, so an old project opens exactly as it did before — the
 *  restore MUST be explicit rather than omitted, or `set()`'s partial merge
 *  would silently leave the PREVIOUS project's map views (their colour limits
 *  and slice positions, in other datasets' units) on the newly opened one.
 *  That cross-project leak is the failure `loadWorkspace`'s own `workbooks`
 *  comment calls out.
 *
 *  `liveDatasetIds` is passed by every caller, `loadWorkspace` included, so a
 *  hand-built `WorkspaceState` cannot install an entry for a dataset this load
 *  does not have. */
export function loadedMapViews(raw: unknown, liveDatasetIds?: ReadonlySet<string>): MapViewMap {
  return sanitizeMapViews(raw, liveDatasetIds);
}

export type { MapAnnotation, MapSliceDef, MapViewMap, MapViewState };
