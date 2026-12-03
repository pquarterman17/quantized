// The Stat dataset of an Origin column chart over text categories (`OriginFigure.bar_categories`): the
// curves' text X joined by category (`lib/originCategoryJoin`), built beside the books and reused on
// re-apply like a cross-book overlay (same `origin_overlay_source` family key). Returns the dataset the
// single-layer apply puts on Stage. LAZY: reached only from the Origin apply body.

import { categoryChartData } from "../lib/originCategoryJoin";
import { originOverlayDataset } from "../lib/originOverlayFigure";
import type { OriginFigure } from "../lib/types";
import { nextDatasetId } from "./idSeq";
import type { AppState } from "./useApp";

type SliceSet = (partial: Partial<AppState> | ((s: AppState) => Partial<AppState>)) => void;
type SliceGet = () => AppState;

/** The dataset the figure's category chart reads (`id`) and the channels of its curves (`ys`), or null for any
 *  other figure (or when a part of it is no longer there: the caller then fails closed). The caller must plot `ys`
 *  by name: the app's own choice of channels skips a column that is blank at the start, and a series Origin draws
 *  in one category only (Etna Graph17's FeO) then vanished from its stack. */
export function stageCategoryDataset(
  set: SliceSet,
  get: SliceGet,
  fig: OriginFigure,
  name: string,
  familyIds: ReadonlySet<string>,
  overlaySource: string,
  entryId: string,
): { id: string; ys: number[] } | null {
  const built = fig.bar_categories ? categoryChartData(fig, get().datasets) : null;
  if (!built) return null;
  const existing = get().datasets.find((d) => familyIds.has(String((d.data.metadata ?? {}).origin_overlay_source ?? "")));
  const id = existing?.id ?? nextDatasetId();
  const refreshed = { ...originOverlayDataset(id, name, built.data, overlaySource, entryId, existing), errorRoles: built.errors };
  if (existing) set((s) => ({ datasets: s.datasets.map((d) => (d.id === id ? refreshed : d)) }));
  else get().addDataset(refreshed, undefined, true); // the target window is already chosen
  return { id, ys: built.ys };
}
