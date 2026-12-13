// The table layers of the open plot windows, as the Figure Page's values-table blocks read them
// (docs/mixed_content_page.md): the focused window's live layers and each background window's own view, through the
// same reader the layer editor uses. Imported only by the (lazy) Figure Page workshop.

import { sanitizeLayers } from "../lib/graphLayers";
import type { TableLayer } from "../lib/graphLayersSanitize";
import { blockStatus, type BlockStatus } from "../lib/pageBlock";
import { displayedWindowTitle } from "../lib/plotview";
import { slotBlock } from "../lib/pageBlockSlots";
import type { PageSlot } from "../lib/figurepageActions";
import { layersOf } from "./graphLayerEdit";
import { useApp } from "./useApp";

export interface LiveTableLayer { key: string; windowName: string; windowId: string; layer: TableLayer }

/** Every table layer of every open plot window, keyed `<window id>/<layer id>`. */
export function liveTableLayers(): LiveTableLayer[] {
  const s = useApp.getState();
  const out: LiveTableLayer[] = [];
  for (const w of s.plotWindows) {
    if (w.kind !== "plot") continue;
    for (const layer of sanitizeLayers(layersOf(w.id))) {
      if (layer.kind === "table") out.push({ key: `${w.id}/${layer.id}`, windowName: displayedWindowTitle(w, s.datasets), windowId: w.id, layer });
    }
  }
  return out;
}

/** What a block slot's source says now (null for a slot with no readable block). */
export function slotBlockStatus(slot: PageSlot): BlockStatus | null {
  const b = slotBlock(slot);
  if (!b) return null;
  const { datasets, analysisResults } = useApp.getState();
  const data = new Map(datasets.map((d) => [d.id, d.data]));
  return blockStatus(b, new Map(liveTableLayers().map((l) => [l.key, l.layer])), data, { datasets, results: analysisResults });
}
