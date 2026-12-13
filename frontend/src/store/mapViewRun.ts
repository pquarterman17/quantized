// The bodies of the map-view writers (bundle diet slice 39,
// `plans/BUNDLE_HEADROOM.md`), moved verbatim out of the entry chunk: colormap,
// colour scale and limits, the 3-D view, cell labels, slices, annotations and
// the painted-limits report. Every caller is a lazy map surface.
// store/moreActionsLazy.ts is the eager proxy; store/mapView.ts keeps the state,
// the interface and the doc comments.
import { mapViewFor, sameColorLimits, type MapViewState } from "../lib/mapView";
import { sameMap3d } from "../lib/mapView3d";
import { pickColormap, pickIsNoop } from "./mapColormapPick";
import { nextPlotObjectId } from "./idSeq";
import type { MapViewSlice } from "./mapView";
import type { AppState } from "./useApp";

type SliceSet = (partial: Partial<AppState> | ((s: AppState) => Partial<AppState>)) => void;
type SliceGet = () => AppState;

export type MapViewRun = Omit<MapViewSlice, "mapViews" | "mapPaintedLimits">;

/** The trailing `-<n>` sequence number off a `nextDatasetId`-shaped id
 *  (`ds-<t36>-<n>`), for a short history-label disambiguator (P2.8 review
 *  round 4, finding 8) — `"#4"` rather than the whole id. Falls back to the
 *  id itself for anything that does not look generated (a hand-built id in a
 *  test, or a future id shape), so the label never shows nothing at all. */
function shortDatasetId(id: string): string {
  const n = id.slice(id.lastIndexOf("-") + 1);
  return n || id;
}

export function createMapViewRun(set: SliceSet, get: SliceGet): MapViewRun {
  /** This dataset's entry as it stands (the default when it has none). */
  const at = (datasetId: string): MapViewState => mapViewFor(get().mapViews, datasetId);

  /** Apply `fn` to ONE dataset's entry under ONE history entry. Each caller
   *  checks FIRST that it is really a change: a no-op writer must not consume
   *  an undo step, change the field identity, dirty the project or schedule an
   *  autosave. An entry that edits its way BACK to the default is left in
   *  place — `isDefaultMapViews`/`serializeMapViews` both judge it by value,
   *  so it still costs the saved document nothing. */
  const edit = (datasetId: string, label: string, fn: (v: MapViewState) => MapViewState) => {
    // The label NAMES the dataset (P2.8 review round 3, finding 9). Now that
    // the writers are per-dataset, two open maps push steps that would
    // otherwise read identically ("change map colormap") in the undo menu,
    // with nothing to say which map they belong to. Same form as
    // `store/workbookTransfer.ts`'s `paste workbook "<name>"`; a dataset the
    // store no longer has (removed between the gesture and the write) keeps
    // the bare label rather than inventing a name.
    //
    // A NAME alone is not always enough (P2.8 review round 4, finding 8): two
    // datasets routinely share one — the same file imported twice, or from
    // two workbooks — and then the label is ambiguous again, right back to
    // "which map does this belong to?". When another LIVE dataset has the
    // same name, append the dataset's own short id (the sequence suffix
    // `nextDatasetId` assigns, e.g. "#4") as a disambiguator; a unique name
    // is left exactly as round 3 shipped it, so every existing label and test
    // for the common case is untouched.
    const datasets = get().datasets;
    const name = datasets.find((d) => d.id === datasetId)?.name;
    const collides = name != null && datasets.filter((d) => d.name === name).length > 1;
    const named = name ? `${label} "${name}"${collides ? ` #${shortDatasetId(datasetId)}` : ""}` : label;
    get().recordHistory(named);
    set((s) => ({
      mapViews: { ...s.mapViews, [datasetId]: fn(mapViewFor(s.mapViews, datasetId)) },
    }));
  };

  return {
    reportMapPaintedLimits: (datasetId, painted) => {
      if (!datasetId) return;
      const prev = get().mapPaintedLimits[datasetId];
      if (prev !== undefined && sameColorLimits(prev === null ? null : [prev[0], prev[1]], painted)) return;
      set((s) => ({ mapPaintedLimits: { ...s.mapPaintedLimits, [datasetId]: painted } }));
    },
    clearMapPaintedLimits: (datasetId) => {
      if (!datasetId || !(datasetId in get().mapPaintedLimits)) return;
      set((s) => {
        const { [datasetId]: _dropped, ...rest } = s.mapPaintedLimits;
        return { mapPaintedLimits: rest };
      });
    },
    setMapColormap: (datasetId, colormap, overPage = false) => {
      if (!datasetId || pickIsNoop(at(datasetId), colormap, overPage)) return;
      edit(datasetId, "change map colormap", (v) => pickColormap(v, colormap, overPage));
    },
    setMapLogZ: (datasetId, logZ) => {
      if (!datasetId || at(datasetId).logZ === logZ) return;
      edit(datasetId, "change map color scale", (v) => ({ ...v, logZ }));
    },
    setMapColorLimits: (datasetId, colorLimits) => {
      if (!datasetId || sameColorLimits(at(datasetId).colorLimits, colorLimits)) return;
      edit(datasetId, "change map color limits", (v) => ({ ...v, colorLimits }));
    },
    setMapView3d: (datasetId, view3d) => {
      if (!datasetId || sameMap3d(at(datasetId).view3d, view3d)) return;
      edit(datasetId, "change map 3-D view", ({ view3d: _old, ...v }) => ({ ...v, ...(view3d ? { view3d } : {}) }));
    },
    setMapCellLabels: (datasetId, cellLabels) => {
      if (!datasetId || JSON.stringify(at(datasetId).cellLabels) === JSON.stringify(cellLabels)) return;
      edit(datasetId, "change map cell labels", (v) => ({ ...v, cellLabels })); // undefined = off
    },
    addMapSlice: (datasetId, def) => {
      if (!datasetId) return null;
      const id = nextPlotObjectId("mslice");
      edit(datasetId, "add map slice", (v) => ({ ...v, slices: [...v.slices, { ...def, id }] }));
      return id;
    },
    removeMapSlice: (datasetId, id) => {
      if (!datasetId || !at(datasetId).slices.some((s) => s.id === id)) return;
      edit(datasetId, "delete map slice", (v) => ({
        ...v,
        slices: v.slices.filter((s) => s.id !== id),
      }));
    },
    addMapAnnotation: (datasetId, x, y, text, space) => {
      if (!datasetId) return null;
      const id = nextPlotObjectId("mann");
      edit(datasetId, "add map annotation", (v) => ({
        ...v,
        annotations: [...v.annotations, { id, x, y, text, space }],
      }));
      return id;
    },
    removeMapAnnotation: (datasetId, id) => {
      if (!datasetId || !at(datasetId).annotations.some((a) => a.id === id)) return;
      edit(datasetId, "delete map annotation", (v) => ({
        ...v,
        annotations: v.annotations.filter((a) => a.id !== id),
      }));
    },
  };
}
