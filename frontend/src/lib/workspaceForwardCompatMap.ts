// The map classifications for workspaceForwardCompat.ts: a map view's pinned text, the per-dataset map view and a plot
// recipe's captured map view. Split out of workspaceForwardCompat.ts for the .ts size ceiling; read that file's header for
// what each class means and how to extend a map. CLASSIFICATIONS there lists all three, so the test's ratchet still sees them.

import type { MapAnnotation, MapViewState } from "./mapView";
import type { RecipeMapView } from "./plotRecipeSchema";
import type { V034Class } from "./workspaceForwardCompat";

type Classify<T> = Record<keyof T, V034Class>;
const V = "v034" as const;
const G = "gated" as const;
const S = "safe-drop" as const;

// A map view's pinned text (`mapViews[id].annotations`): a different type from `Annotation`.
export const MAP_ANNOTATION: Classify<MapAnnotation> = { id: V, x: V, y: V, text: V, space: V };
// The per-dataset map view (`.dwk` `mapViews[datasetId]`). 0.34's
// sanitizeMapView keeps only the five fields it knows, so the static 3-D view is
// dropped on a 0.34 open + save (measured with the `git archive v0.34.0` procedure).
export const MAP_VIEW: Classify<MapViewState> = {
  colormap: V, logZ: V, colorLimits: V, slices: V, annotations: V,
  view3d: G, cellLabels: G, scaleBar: G,
  // `look` (palette extras and the colour bar: lib/mapLook.ts): SAFE-DROP, classified by hand against
  // `git show v0.46.0:frontend/src/lib/mapView.ts`. Its sanitizeMapView builds the entry field by field and reads no
  // `look`, so v0.46.0 drops it on open + save and draws the map with its colormap (viridis unless the file says
  // another of the four) and the plain bar: plainer, never a wrong value, and `colormap`, `logZ`, `colorLimits`, the
  // slices and the labels beside it are kept. Not gated.
  // The look also holds the map's kind, levels and lines (a map kept the Contour toggle before): the same key, so the same drop.
  look: S,
};

// A plot recipe's captured map view (`plotRecipes[].map`): 0.34's sanitizeMapView
// keeps colormap/logZ/colorLimits only (measured the same way).
export const RECIPE_MAP_VIEW: Classify<RecipeMapView> = {
  colormap: V, logZ: V, colorLimits: V,
  view3d: G,
};
