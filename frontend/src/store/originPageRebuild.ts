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
import { figureLayerFamily } from "../lib/originFigures";
import { withResolvedAxisTitles } from "../lib/originAxisTitles";
import { joinSharedAxes } from "../lib/originSharedAxes";
import { originFigureWithSourceMappings } from "../lib/originSources";
import type { OriginApplyLibs } from "./originApplyLibs";
import { layerOverlays } from "./originApplyPanels";
import type { AppState } from "./useApp";

export type PageRebuild =
  | { composition: SpatialComposition; needs: string[] }
  | { reason: string };

/** The page graph `figureId` made, as the saved datasets draw it. `needs`: the ids of the books it reads that are still lazy
 *  (`pending`), which the caller resolves and then asks again. A `reason` says why there is no page to put back. */
export function rebuildPage(s: Pick<AppState, "originFigures" | "datasets">, figureId: string, libs: OriginApplyLibs): PageRebuild {
  const entry = s.originFigures.find((f) => f.id === figureId);
  if (!entry) return { reason: "its figure is no longer in the project" };
  const family = figureLayerFamily(entry, s.originFigures);
  const siblings = s.datasets.filter((d) => entry.siblingIds.includes(d.id));
  const prepare = (m: typeof entry) => withResolvedAxisTitles(originFigureWithSourceMappings(m, siblings), siblings);
  const each = family.map(prepare);
  const joined = joinSharedAxes(each); // as the apply reads the page (F-1661); a page saved with one panel per layer keeps them
  const prepared = joined.length > 1 ? joined : each;
  if (family.length < 2) return { reason: "its figure no longer draws as a page" };
  // Two ways an apply makes a page (store/originApplyRun.ts): layers that each plot several books get an overlay book per
  // layer (`staged`) and must lay out on a TRUSTED page; otherwise each layer's own book is its panel. Which one applies
  // is a property of the figure, so the same one is tried here and a failure of it is final (no quiet switch to the other).
  const staged = layerOverlays(prepared, siblings, s.datasets, true);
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
  return { composition, needs };
}
