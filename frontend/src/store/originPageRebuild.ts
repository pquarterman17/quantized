// Rebuild a window's spatial page from the saved project, WITHOUT applying the figure (store/windowPageRestore.ts).
//
// An apply (`runOriginFigureApply` -> `applySpatialPanels`) does two things: it rebuilds the layers' overlay books from the
// source books and resets the window's view (stack mode, page fit, page setup, axes). A reopened workspace already holds both,
// as the user left them: the overlay books (with any edits) are datasets of the file, and the window's own view is saved.
// Re-applying would discard those edits behind a confirmation dialog nobody asked for and overwrite the window's view. So the
// page is rebuilt the same way an apply builds it (same family, same `layerOverlays` mapping, same trusted-layout test) but
// resolved against the datasets AS SAVED, and nothing is committed. Lazy, with the apply chunk.

import type { SpatialComposition } from "../lib/composition";
import { spatialComposition } from "../lib/compositionSpatial";
import { figureLayerFamily, type OriginFigureEntry } from "../lib/originFigures";
import { withResolvedAxisTitles } from "../lib/originAxisTitles";
import { coveredLayerNotice } from "../lib/originPanelPairs";
import { joinSharedAxes } from "../lib/originSharedAxes";
import { originFigureWithSourceMappings } from "../lib/originSources";
import { needsOwnColumns } from "../lib/originXAsY";
import type { Dataset } from "../lib/types";
import type { OriginApplyLibs } from "./originApplyLibs";
import { layerOverlays } from "./originApplyPanels";
import type { AppState } from "./useApp";

export type PageRebuild =
  | { composition: SpatialComposition; needs: string[]; note?: string }
  | { reason: string };

/** The page's layers as the file holds them, with their overlay books. Layers that stand on the same axes are read as one, as
 *  the apply does (F-1661), but only where the file holds the overlay book THAT layer draws from: a page saved before layers
 *  were joined has a panel, and perhaps an overlay with the user's edits, per layer, and keeps them (`apart`). */
function savedLayers(each: OriginFigureEntry[], siblings: Dataset[], datasets: Dataset[]) {
  const joined = joinSharedAxes(each);
  let layers = joined.length > 1 ? joined : each;
  for (;;) {
    const staged = layerOverlays(layers, siblings, datasets, true);
    const without = layers.filter((m) => m.figure.layers_joined && !holdsJoined(m, staged?.family.find((e) => e.id === m.id)?.datasetId, siblings, datasets));
    if (!without.length) return { layers, staged, apart: layers.length > joined.length };
    const own = new Set(without.flatMap((m) => m.figure.layers_joined!));
    layers = [...layers.filter((m) => !without.includes(m)), ...each.filter((e) => own.has(e.figure.layer ?? 1))]
      .sort((a, b) => (a.figure.layer ?? 1) - (b.figure.layer ?? 1));
  }
}

/** Is `id`, the book joined layer `m` draws from, one the project holds with every curve of `m`: its source book, or an overlay built for the same layers? */
function holdsJoined(m: OriginFigureEntry, id: string | null | undefined, siblings: Dataset[], datasets: Dataset[]): boolean {
  if (!id || id === m.datasetId) return !needsOwnColumns(siblings, m.figure);
  const built = datasets.find((d) => d.id === id)?.data.metadata?.origin_overlay_joined;
  return Array.isArray(built) && built.join() === m.figure.layers_joined!.join();
}

/** Does the book `id` that layer `m` draws from have a column for every curve? An overlay an earlier version saved may lack some, and
 *  a source book draws neither its X column nor one column twice. */
function holdsEveryCurve(m: OriginFigureEntry, id: string | null | undefined, built: Dataset[], siblings: Dataset[], datasets: Dataset[]): boolean {
  const now = built.find((d) => d.id === id);
  if (!now) return !needsOwnColumns(siblings, m.figure);
  const held = datasets.find((d) => d.id === id);
  return !held || held.pending != null || held.data.labels.length >= now.data.labels.length;
}

/** The page graph `figureId` made, as the saved datasets draw it. `needs`: the ids of the books it reads that are still lazy
 *  (`pending`), which the caller resolves and then asks again. A `reason` says why there is no page to put back. */
export function rebuildPage(s: Pick<AppState, "originFigures" | "datasets">, figureId: string, libs: OriginApplyLibs): PageRebuild {
  const entry = s.originFigures.find((f) => f.id === figureId);
  if (!entry) return { reason: "its figure is no longer in the project" };
  const family = figureLayerFamily(entry, s.originFigures);
  const siblings = s.datasets.filter((d) => entry.siblingIds.includes(d.id));
  const prepare = (m: typeof entry) => withResolvedAxisTitles(originFigureWithSourceMappings(m, siblings), siblings);
  const each = family.map(prepare);
  if (family.length < 2) return { reason: "its figure no longer draws as a page" };
  // Two ways an apply makes a page (store/originApplyRun.ts): layers that each plot several books get an overlay book per
  // layer (`staged`) and must lay out on a TRUSTED page; otherwise each layer's own book is its panel. Which one applies
  // is a property of the figure, so the same one is tried here and a failure of it is final (no quiet switch to the other).
  const { layers: prepared, staged, apart } = savedLayers(each, siblings, s.datasets);
  const have = new Set(s.datasets.map((d) => d.id));
  if (staged?.datasets.some((d) => !have.has(d.id))) return { reason: "a layer's overlay book is gone from the project" };
  const layers = staged ? staged.family : prepared;
  const result = libs.resolveSpatialPanels(layers, s.datasets);
  if (!result) return { reason: "a layer's data is gone from the project" };
  if (staged && (result.layout === "ordinal" || result.droppedOverlays > 0)) return { reason: "its page layout is no longer trusted" };
  const composition = spatialComposition(result.panels);
  if (composition?.kind !== "spatial") return { reason: "its layers did not form a page" };
  const needs = [...new Set(layers.map((m) => m.datasetId).filter((id): id is string => !!id))]
    .filter((id) => s.datasets.find((d) => d.id === id)?.pending != null);
  const whole = !(apart && coveredLayerNotice(result.panels, layers)) && prepared.every((m, i) => holdsEveryCurve(m, layers[i].datasetId, staged?.datasets ?? [], siblings, s.datasets));
  return { composition, needs, ...(whole ? {} : { note: `${entry.figure.name}: the saved page does not show every curve of the graph. Open the graph again from the Library to draw them all.` }) };
}
