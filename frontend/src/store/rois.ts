// The ROI slice (RSM_CUTS_PLAN item 4): box/ruler/sector state for the
// RSM map's cut tools, extracted out of useApp.ts under the store-size
// ratchet (architecture.test.ts's STORE_PINS) exactly like store/windows.ts
// / store/graphBuilder.ts — useApp.ts sits AT its pin (2868) with ZERO
// headroom, so this slice's own composition lines (import + AppState extends
// member + the `...createRoisSlice(set, get)` spread) are paid for by
// RELOCATING `rsmPeaks`/`setRsmPeaks` out of useApp.ts into this file
// (item 4's explicit instruction — the two are cohesive: both are RSM
// map-overlay state). This is a pure relocation: every existing
// `useApp((s) => s.rsmPeaks)` / `useApp((s) => s.setRsmPeaks)` selector, and
// every `rsmPeaks: null` Partial<AppState> patch elsewhere (windows.ts's
// `focusTransientReset`, useApp.ts's `duplicateDataset`), keeps compiling
// and working unchanged — they only ever reference the FIELD, which still
// exists on the composed `AppState` via this slice's entry in the `extends`
// list, never the file it happens to live in.
//
// `savedRois` (item 8's Saved ROIs card) follows the exact CRUD shape
// `store/graphBuilder.ts`'s `savedPlotSpecs` already established (save /
// duplicate-by-apply / delete, each wrapped in `recordHistory` so it's
// undoable). It now ALSO round-trips through `.dwk` (item 13): `serializeRois`/
// `deserializeRois` (store/roisCodec.ts) are lib/workspace.ts's ONLY hook into this slice —
// that module extracted `mergeWorkspace` to `lib/workspaceMerge.ts` to fund
// the few lines this hook-in costs (its own pin dropped from 754 accordingly;
// see workspace.test.ts's "workspace saved-ROI persistence" suite for the
// round-trip + back-compat + corrupt-entry coverage). Deliberately NOT
// `mapRoi`/`mapRuler` — those are the WORKING/in-progress box or ruler, the
// ROI analogue of an unsaved Graph Builder spec-in-progress (which also
// doesn't survive a `.dwk`, only a named `savedPlotSpec` does): they carry no
// name/identity to validate against on reload, and restoring one after a
// restart onto whatever dataset happens to be active could show a box drawn
// against a completely different map's axes. Surviving a dataset SWITCH
// within a session (this file's next comment block) is a different, narrower
// guarantee than surviving an app RESTART — only the named, saved definitions
// get the latter.
//
// WHY mapRoi/mapRuler are NOT in `focusTransientReset` (windows.ts) — this
// is the one deliberate exception every other transient tool/gadget field in
// that list is subject to, so it needs stating once, here, where a future
// reader who notices the asymmetry will look: Resolved decisions says a
// drawn/typed ROI "survives across dataset switches" ON PURPOSE — that IS
// the "repeat this cut on the next dataset" workflow the batch feature
// (item 9) builds on. Clearing it on every focus/dataset switch (like
// `fitOverlay`/`peakOverlay`/the gadget results are) would make a user
// re-draw the same box for every map they compare, defeating the point of
// having a NAMED, sticky selection at all. `rsmPeaks`, by contrast, keeps
// its historical clear-on-switch behavior (still routed through
// `focusTransientReset`) — markers belong to the analysis run that produced
// them, not to a box the user is actively reusing.
//
// Sector geometry (MAIN_PLAN item 41, folded up from RSM_CUTS_PLAN #25)
// joins mapRoi/mapRuler here for the identical reason. Unlike a box reused
// deliberately across maps, sector defaults depend on each dataset's q
// extent. `mapSector` therefore owns one scratch value per dataset so two
// visible map windows cannot overwrite each other's scientific bounds.
// `setMapSector` is the authoritative dataset-scoped writer. A value typed
// into the active dataset's panel and a drag on that dataset's wedge still
// update the SAME entry and stay in sync. The state used to be
// component-local `useState` inside `useRoiCuts.ts`, which is why the wedge
// had to mount a SECOND `useRoiCuts()` instance and drive its setters
// directly to reach it — a second, independently-mounted `RoiCutsPanel`
// never saw a live drag from the first. Moving it here is that fix, not a
// new feature. Same non-`.dwk`, non-undo treatment as mapRoi/mapRuler and
// for the same reason: in-progress scratch, not a committed/named edit —
// `serializeRois` (store/roisCodec.ts) stays `savedRois`-only, and `store/history.ts`'s
// `HistorySnapshot` is an inclusion allowlist `mapSector` is deliberately
// left off, exactly how mapRoi/mapRuler are already excluded from it.
// Unlike mapRoi/mapRuler it is NOT nullable — the Sector card always shows
// values (a full-circle default), so there is no "nothing drawn yet" state
// to represent; `useRoiCuts.ts`'s per-active-dataset effect re-primes it
// from the new dataset's own extents, unchanged from when that reset lived
// in local state.

import { createMapViewSlice, type MapViewSlice } from "./mapView";
import type { RsmPeak } from "../lib/types";
import type { RoiDef, RoiRect, RoiRuler } from "../lib/roi";
import type { RoiPolygon } from "../lib/roiPolygon";
import type { AppState } from "./useApp";

type SliceSet = (partial: Partial<AppState> | ((s: AppState) => Partial<AppState>)) => void;
type SliceGet = () => AppState;

let _roiSeq = 0;
const nextRoiId = (): string => `roi-${Date.now().toString(36)}-${++_roiSeq}`;

/** The Sector card's working fields (MAIN_PLAN item 41) — an annulus in
 *  `phiMin..phiMax` / `secMin..secMax` (the latter is q-magnitude on the
 *  true-polar branch, a secondary axis extent on the pole-figure branch —
 *  see `useRoiCuts.ts::polarBranch`), the center/half-width vs min/max entry
 *  toggle (`phiParam`), and the profile request's bins/reduce mode. Raw
 *  fields only — which of `phiMin/phiMax` vs `phiCenter/phiHalfWidth` is
 *  CANONICAL right now depends on `phiParam`; `useRoiCuts.ts::
 *  effectivePhiBounds` resolves that, same division of labour as this
 *  file's other pure-data-in-here / derivation-in-the-hook slices. */
export interface MapSectorState {
  phiParam: "center" | "bounds";
  phiCenter: number;
  phiHalfWidth: number;
  phiMin: number;
  phiMax: number;
  secMin: number;
  secMax: number;
  sectorBins: number;
  sectorMode: "sum" | "mean";
}

// P2.8's durable map view (`store/mapView.ts`) is composed THROUGH this slice
// rather than through a spread of its own in useApp.ts — that module is at its
// store-size pin with zero headroom, which is this file's own reason to exist.
// See store/mapView.ts's header; `loadedMapViews` is re-exported at the bottom
// so `loadWorkspace` (store/workspaceHydration.ts, P4.1's fourth domain) can
// import it directly.
export interface RoisSlice extends MapViewSlice {
  // Relocated verbatim from useApp.ts — see this file's header.
  rsmPeaks: { datasetId: string; peaks: RsmPeak[] } | null; // markers on the 2D map
  setRsmPeaks: (rsmPeaks: { datasetId: string; peaks: RsmPeak[] } | null) => void;

  /** The live/working box ROI — drawn on the map (item 6's `useMapRoi`) OR
   *  typed into the panel (item 8's numeric fields); Resolved decisions:
   *  "type exact bounds -> RoiCutsPanel fields -> store.mapRoi (same field
   *  = in sync)", so both entry points read/write this ONE field. Survives
   *  a dataset switch — see this file's header for why. */
  mapRoi: RoiRect | null;
  setMapRoi: (mapRoi: RoiRect | null) => void;
  /** The live/working cut ruler (item 7's radial/transverse tool) — same
   *  survive-a-dataset-switch contract as `mapRoi`. */
  mapRuler: RoiRuler | null;
  setMapRuler: (mapRuler: RoiRuler | null) => void;
  /** The live/working polygon (lib/roiPolygon.ts): a closed outline drawn with
   *  the map's Polygon tool. Same working-shape contract as `mapRoi`: outside
   *  undo and the `.dwk`, survives a dataset switch, and exclusive with the box
   *  and the ruler (setting one retires the others). Only ROI volume reads it;
   *  every rectangle consumer refuses it with a reason. */
  mapPolygon: RoiPolygon | null;
  setMapPolygon: (mapPolygon: RoiPolygon | null) => void;

  /** Dataset-owned sector scratch state. Not persisted or undoable; it only
   * prevents concurrently visible maps from sharing incompatible q bounds. */
  mapSector: Record<string, MapSectorState>;
  setMapSector: (datasetId: string, patch: Partial<MapSectorState>) => void;

  /** Every named saved ROI (item 8's Saved ROIs card): box, ruler, or
   *  sector. In-memory only until item 13 pays `lib/workspace.ts`'s pin for
   *  `.dwk` round-tripping. */
  savedRois: RoiDef[];
  /** Save the CURRENT working ROI under `name` ("" -> "Untitled ROI") —
   *  `mapRoi` wins if both a box and a ruler are somehow set (shouldn't
   *  happen: `applySavedRoi`/the drawing tools keep them mutually
   *  exclusive, but this stays defensive rather than silently dropping a
   *  ruler). Returns the new saved id, or null when NEITHER is set (nothing
   *  to save). */
  saveRoi: (name: string) => string | null;
  /** Load a saved ROI back into the matching working slot (`mapRoi` for
   *  kind:"rect", `mapRuler` for kind:"ruler"), clearing the OTHER slot so
   *  the map never shows a stale box behind a newly-applied ruler (or vice
   *  versa). A kind:"sector" entry has no working-slot counterpart —
   *  item 8's sector card owns its own numeric fields directly — so this is
   *  a no-op for it (the panel reads `savedRois` itself to populate them).
   *  A no-op for an unknown id, matching `applySavedRoi`'s siblings
   *  elsewhere in the store (e.g. `setActivePlotSpecId`'s neighbors). */
  applySavedRoi: (id: string) => void;
  /** Removes the saved entry. A no-op for an unknown id. */
  removeSavedRoi: (id: string) => void;
}

/** The three working shapes, by saved-ROI kind (a saved entry keeps its shape under its kind's own name). */
const SLOT = { rect: "mapRoi", ruler: "mapRuler", polygon: "mapPolygon" } as const;

/** Set one working shape; a non-null one retires the other two (the map shows one at a time). */
const working = (key: (typeof SLOT)[keyof typeof SLOT], v: unknown): Partial<AppState> =>
  (v ? { mapRoi: null, mapRuler: null, mapPolygon: null, [key]: v } : { [key]: v }) as Partial<AppState>;

export function createRoisSlice(set: SliceSet, get: SliceGet): RoisSlice {
  return {
    ...createMapViewSlice(set, get),
    rsmPeaks: null,
    setRsmPeaks: (rsmPeaks) => set({ rsmPeaks }),

    mapRoi: null,
    setMapRoi: (mapRoi) => set(working("mapRoi", mapRoi)),
    mapRuler: null,
    setMapRuler: (mapRuler) => set(working("mapRuler", mapRuler)),
    mapPolygon: null,
    setMapPolygon: (mapPolygon) => set(working("mapPolygon", mapPolygon)),

    mapSector: {},
    setMapSector: (datasetId, patch) => set((st) => ({
      mapSector: {
        ...st.mapSector,
        [datasetId]: { ...st.mapSector[datasetId], ...patch } as MapSectorState,
      },
    })),

    savedRois: [],
    saveRoi: (name) => {
      const s = get();
      const nm = name.trim() || "Untitled ROI";
      // A box on a plain map ("map" space) has no saved form (the project file knows only the RSM spaces
      // for it); a polygon does: its vertices and the two channel names it was drawn on (roisCodec.ts).
      if (s.mapRoi?.space === "map") return null;
      const kind = s.mapRoi ? "rect" : s.mapRuler ? "ruler" : s.mapPolygon ? "polygon" : null;
      if (!kind) return null;
      const def = { id: nextRoiId(), name: nm, kind, [kind]: s[SLOT[kind]] } as RoiDef;
      get().recordHistory("save ROI");
      set((st) => ({ savedRois: [...st.savedRois, def] }));
      return def.id;
    },
    applySavedRoi: (id) => {
      const def = get().savedRois.find((r) => r.id === id);
      if (!def) return;
      const kind = def.kind as keyof typeof SLOT;
      if (SLOT[kind]) set(working(SLOT[kind], (def as Record<string, unknown>)[kind]));
      // kind:"sector" — see the field's own doc above; item 8 reads
      // savedRois directly for its sector card, no working-slot hand-off.
    },
    removeSavedRoi: (id) => {
      if (!get().savedRois.some((r) => r.id === id)) return;
      get().recordHistory("remove saved ROI");
      set((st) => ({ savedRois: st.savedRois.filter((r) => r.id !== id) }));
    },
  };
}

// Re-exported for store/workspaceHydration.ts's `loadWorkspace` (P4.1's
// fourth domain) — see store/mapView.ts's header for why the restore rides
// this module's existing export rather than a new one straight off mapView.ts.
export { loadedMapViews } from "./mapView";
