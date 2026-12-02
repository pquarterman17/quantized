// The Stat dataset of an Origin box / violin page that plots a text column of its book as a value
// (`lib/originStatTextValues`): built beside the book, reused on re-apply like a cross-book overlay
// (same `origin_overlay_source` family key), and returned as the dataset the single-layer apply puts on
// Stage. LAZY: reached only from the Origin apply body (`store/originApplyRun.ts`).

import { originOverlayDataset } from "../lib/originOverlayFigure";
import { statTextValueData } from "../lib/originStatTextValues";
import type { Dataset, OriginFigure } from "../lib/types";
import { nextDatasetId } from "./idSeq";
import type { AppState } from "./useApp";

type SliceSet = (partial: Partial<AppState> | ((s: AppState) => Partial<AppState>)) => void;
type SliceGet = () => AppState;

/** The id of the dataset the figure's Stat Stage reads: a derived one when a plotted column is a text
 *  column of the book, else null (the caller keeps the book itself). */
export function stageStatTextDataset(
  set: SliceSet,
  get: SliceGet,
  source: Dataset | undefined,
  fig: OriginFigure,
  name: string,
  familyIds: ReadonlySet<string>,
  overlaySource: string,
  entryId: string,
): string | null {
  const data = source ? statTextValueData(fig, source.data) : null;
  if (!data) return null;
  const existing = get().datasets.find((d) => familyIds.has(String((d.data.metadata ?? {}).origin_overlay_source ?? "")));
  const id = existing?.id ?? nextDatasetId();
  const refreshed = originOverlayDataset(id, name, data, overlaySource, entryId, existing);
  if (existing) set((s) => ({ datasets: s.datasets.map((d) => (d.id === id ? refreshed : d)) }));
  else get().addDataset(refreshed, undefined, true); // the target window is already chosen
  return id;
}
