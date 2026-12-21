// The `.dwk` reader of lib/mapView.ts, moved verbatim (bundle diet slice 40): only the workspace parse
// and the load body call it, both from lazy chunks, so it ships with them. Importers name this module
// directly.
import { sanitizeHalfLim } from "./axisLimRead";
import type { ColormapName } from "./colormap";
import type { MapLook } from "./mapLook";
import type { MapScaleBar } from "./mapScaleBarOptions";
import { cellLabelsField } from "./cellLabelOptions";
import { sanitizeMap3d } from "./mapView3d";
import { uniqueIds } from "./uniqueIds";
import { COLORMAP_NAMES, DEFAULT_MAP_VIEW, EMPTY_MAP_VIEWS, isDefaultMapView, type MapAnnotation, type MapSliceDef, type MapViewMap, type MapViewState } from "./mapView";

/** Trust-boundary caps for a hand-edited or third-party `.dwk`. Nothing in the
 *  UI can reach them (a cut is one click and a label one dialog), but
 *  `sanitizeMapViews` is the only thing standing between a crafted document
 *  and the renderer. */
const MAX_SLICES = 200;
const MAX_ANNOTATIONS = 200;
const MAX_LABEL_CHARS = 200;
/** Cap on the number of DATASET ENTRIES a record may carry (P2.8 review round
 *  3, finding 7). The other three caps above are unconditional, but the entry
 *  count used to be bounded only by `liveDatasetIds` — a property of the
 *  CALLERS (both pass it), not of this function. A crafted `.dwk` handed
 *  straight to `sanitizeMapViews` could therefore install an unbounded record.
 *  256 is far above any real project's dataset count and far below a size that
 *  costs anything.
 *
 *  Which 256 survive (P2.8 review round 4, finding 6): the cap keeps the
 *  first 256 entries in `Object.entries(o)`'s order, which for a normal
 *  document (every key a `ds-<t36>-<n>` dataset id, never a bare integer) IS
 *  the `.dwk` file's own key order. It is NOT, in general, the file's textual
 *  order: a JS object's own-property order lists every INTEGER-LIKE key
 *  (`"0"`, `"9999"`, …) ascending numerically, ahead of every other key in
 *  insertion order — a language invariant `for...in`/`Object.keys`/
 *  `Object.entries` all share, applied by the engine when `JSON.parse` builds
 *  the object, before this function ever sees it. By the time `raw` is a JS
 *  object, that reordering has already happened and the original text order
 *  of any integer-like keys is UNRECOVERABLE from here — re-parsing the raw
 *  JSON text to read key order would be a much larger change for a
 *  hand-edited-`.dwk` threat model already bounded by this cap. So: the cap
 *  is deterministic BY KEY ORDER, not by file order, and the two coincide
 *  exactly when no key is integer-like. */
const MAX_VIEWS = 256;

function num(v: unknown): number | null {
  return typeof v === "number" && Number.isFinite(v) ? v : null;
}

function point(raw: unknown): { x: number; y: number } | null {
  if (typeof raw !== "object" || raw === null) return null;
  const o = raw as Record<string, unknown>;
  const x = num(o.x);
  const y = num(o.y);
  return x === null || y === null ? null : { x, y };
}

function sliceDef(raw: unknown): MapSliceDef | null {
  if (typeof raw !== "object" || raw === null) return null;
  const o = raw as Record<string, unknown>;
  const kind = o.kind;
  if (kind !== "h" && kind !== "v" && kind !== "seg") return null;
  const a = point(o.a);
  if (!a) return null;
  const b = point(o.b);
  if (kind === "seg" && !b) return null; // a segment without both ends is not a line
  // An unknown/future space ("hkl", a corrupted value) is DROPPED, not coerced
  // to angular: coercion redraws the slice over the wrong axes, in the wrong
  // place, with no warning. The annotation path below makes the same call.
  if (o.space !== "q" && o.space !== "angular") return null;
  if (typeof o.id !== "string" || !o.id) return null; // no identity to remove/undo against
  // width 0 is legitimate — the toolbar's own default ("single line" in
  // angular, "nearest points only" in Q). A NEGATIVE one is malformed.
  const width = num(o.width) ?? 0;
  if (width < 0) return null;
  return {
    id: o.id,
    kind,
    a,
    ...(kind === "seg" && b ? { b } : {}),
    width,
    space: o.space,
  };
}

function annotation(raw: unknown): MapAnnotation | null {
  if (typeof raw !== "object" || raw === null) return null;
  const o = raw as Record<string, unknown>;
  const x = num(o.x);
  const y = num(o.y);
  if (x === null || y === null || typeof o.text !== "string") return null;
  if (typeof o.id !== "string" || !o.id) return null; // no identity to remove/undo against
  return {
    id: o.id,
    x,
    y,
    text: o.text.slice(0, MAX_LABEL_CHARS),
    // A pre-`space` entry (and any other unknown value) reads as a plain map.
    space: o.space === "q" ? "q" : o.space === "angular" ? "angular" : null,
  };
}

const spread3d = (raw: unknown) => {
  const view3d = sanitizeMap3d(raw);
  return view3d ? { view3d } : {};
};

/** Read ONE dataset's stored view. Drop-malformed-never-throw, the same
 *  degrade `deserializeRois`/`sanitizeCollections` use: a hand-edited or
 *  half-written entry is skipped, never propagated and never fatal. */
export function sanitizeMapView(raw: unknown): MapViewState {
  if (typeof raw !== "object" || raw === null) return DEFAULT_MAP_VIEW;
  const o = raw as Record<string, unknown>;
  // A half-open pair (one side null = auto for that side) is kept; a fully
  // typed pair must still run low -> high.
  const lim = sanitizeHalfLim(o.colorLimits);
  return {
    colormap:
      typeof o.colormap === "string" && COLORMAP_NAMES.includes(o.colormap)
        ? (o.colormap as ColormapName)
        : DEFAULT_MAP_VIEW.colormap,
    logZ: o.logZ === true,
    colorLimits: lim && (lim[0] === null || lim[1] === null || lim[1] > lim[0]) ? lim : null,
    slices: Array.isArray(o.slices)
      ? uniqueIds(o.slices
          .map(sliceDef)
          .filter((s): s is MapSliceDef => s !== null)
          .slice(0, MAX_SLICES))
      : [],
    annotations: Array.isArray(o.annotations)
      ? uniqueIds(o.annotations
          .map(annotation)
          .filter((a): a is MapAnnotation => a !== null)
          .slice(0, MAX_ANNOTATIONS))
      : [],
    ...spread3d(o.view3d),
    ...cellLabelsField(o.cellLabels),
    // Kept as stored: `lib/workspace.ts` (the one place a file is read) cleans it (`cleanScaleBars`), apart from
    // this eager reader so the option's own rules stay with the map's lazy half.
    ...(typeof o.scaleBar === "object" && o.scaleBar ? { scaleBar: o.scaleBar as MapScaleBar } : {}),
    // Kept as stored, cleaned at the file boundary (`lib/mapViewClean.ts`) and again where the map reads it.
    ...(typeof o.look === "object" && o.look ? { look: o.look as MapLook } : {}),
  };
}

/** Read a `.dwk`'s map-view field.
 *
 *  Accepts BOTH shapes: the keyed record written from this round on, and the
 *  single `{datasetId, …}` object written by the first P2.8 commit, which is
 *  migrated into `{[datasetId]: view}`. A legacy object with no `datasetId`
 *  described no map and is dropped.
 *
 *  `liveDatasetIds`, when given, is the parsed document's surviving dataset
 *  ids — an entry keyed by a dataset that did NOT survive the load is
 *  discarded, because its colour limits and slice positions are in that map's
 *  units and would silently mis-describe whatever map opens next
 *  (`store/rois.ts` makes the same call for why an unnamed box is not restored
 *  across a restart). */
export function sanitizeMapViews(raw: unknown, liveDatasetIds?: ReadonlySet<string>): MapViewMap {
  if (typeof raw !== "object" || raw === null || Array.isArray(raw)) return EMPTY_MAP_VIEWS;
  const o = raw as Record<string, unknown>;
  // A top-level `datasetId` STRING is what tells the first cut's single object
  // apart from the keyed record: the first cut always wrote one, and a dataset
  // id is generated (`ds-<t36>-<n>`), so it can never be that string.
  // The type test is load-bearing (P2.8 review round 3, finding 4): a bare
  // `"datasetId" in o` also fired for a KEYED record that happens to hold a
  // dataset whose id is literally "datasetId" — whose value is a view OBJECT,
  // not a string — and then discarded every OTHER dataset's entry with it,
  // contradicting this module's own "drop the malformed one, keep the rest"
  // contract. With the string test that record takes the keyed branch, where
  // its entries (that one included) are sanitized normally; a legacy object
  // with a non-string `datasetId` described no dataset and falls through to
  // the same branch, whose `typeof id !== "string"` guard drops it.
  const entries =
    typeof o.datasetId === "string" ? [[o.datasetId, o] as const] : Object.entries(o);
  const out: Record<string, MapViewState> = {};
  for (const [id, entry] of entries) {
    if (typeof id !== "string" || !id) continue;
    if (liveDatasetIds && !liveDatasetIds.has(id)) continue;
    const v = sanitizeMapView(entry);
    if (!isDefaultMapView(v)) out[id] = v;
    if (Object.keys(out).length >= MAX_VIEWS) break;
  }
  return out;
}
