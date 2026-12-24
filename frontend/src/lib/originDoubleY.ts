// The 2-layer "double-Y" test of an Origin graph window, split out of
// `originFigureSelection` (500-line ceiling). Apply-only: `originFigureSelection`
// re-exports it and `store/originApplyLibs.ts` loads that lazily, so this module
// and `./originPanels` stay out of the entry chunk.

import { figureLayerFamily, type OriginFigureEntry } from "./originFigures";
import { framesCoincide } from "./originPanels";

/** The other layer's entry when `entry` is one half of a genuine Origin
 *  "double-Y" pair: EXACTLY 2 layer-entries share the window (rules out
 *  >2-layer composite/panel windows, which reuse the same multi-layer
 *  mechanism for a structurally different layout — see `figures.py`'s
 *  module docstring), both already resolved to the SAME dataset, and both
 *  carrying at least one decoded curve (partial recall must degrade, never
 *  guess). When all of that holds, `useApp.applyOriginFigure` can offer the
 *  combined view — layer-1 curves on y, layer-2 curves on y2 — instead of
 *  just the clicked layer's own curves. Returns null for everything else:
 *  single-layer figures, cross-book pairs, missing curve recall, or a
 *  ≥3-layer family (a spatial multi-panel candidate instead — see
 *  `resolveFigurePanels`). A pair whose decoded frames do not coincide is two
 *  stacked panels and returns null too.
 *
 *  A layer the importer split over its two Y scales (`second_y_pair`, F-1604)
 *  also finds its other half on a page of more layers, when `composes` says the
 *  page cannot be drawn as panels: alone, it would lose half its curves. */
export function doubleYPartner(
  entry: OriginFigureEntry,
  all: OriginFigureEntry[],
  composes?: (family: OriginFigureEntry[]) => unknown,
): OriginFigureEntry | null {
  let family = figureLayerFamily(entry, all);
  if (family.length > 2 && entry.figure.second_y_pair && composes) {
    const ranged = family.some((e) => e.figure.row_range); // plain panels have no plot range
    if (!ranged && composes(family)) return null;
    const at = JSON.stringify(entry.figure.frame);
    family = family.filter((e) => e.figure.second_y_pair && JSON.stringify(e.figure.frame) === at);
  }
  if (family.length !== 2) return null;
  const partner = family.find((e) => e.id !== entry.id);
  if (!partner) return null;
  if (!entry.datasetId || !partner.datasetId) return null;
  if (entry.datasetId !== partner.datasetId) return null;
  if ((entry.figure.curves ?? []).length === 0) return null;
  if ((partner.figure.curves ?? []).length === 0) return null;
  // Origin draws a y2 layer at its host's EXACT frame. Two DECODED frames that
  // do not coincide are two stacked panels (falcon fig_data), never a right
  // axis; an undecoded frame cannot prove either, so it keeps the idiom.
  const [fa, fb] = [entry.figure.frame, partner.figure.frame];
  if (fa && fb && !framesCoincide(fa, fb)) return null;
  return partner;
}
