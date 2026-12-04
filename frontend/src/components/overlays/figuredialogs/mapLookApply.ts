// Writes a map's look (`lib/mapLook.ts`) into its view as one history entry. Lives with the popup, not in the eager
// map-view store slice, so the start-up bundle does not carry a writer only the popup (and tests) call. A write that
// changes nothing records nothing: no undo step, no new object identity, no autosave.

import { DEFAULT_MAP_VIEW, mapViewFor } from "../../../lib/mapView";
import type { MapLook } from "../../../lib/mapLook";
import { useApp } from "../../../store/useApp";

export function applyMapLook(datasetId: string, look: MapLook | undefined): void {
  const s = useApp.getState();
  const view = mapViewFor(s.mapViews, datasetId);
  if (JSON.stringify(view.look ?? null) === JSON.stringify(look ?? null)) return;
  const name = s.datasets.find((d) => d.id === datasetId)?.name;
  s.recordHistory(name ? `change map look "${name}"` : "change map look");
  const { look: _old, ...rest } = view === DEFAULT_MAP_VIEW ? { ...DEFAULT_MAP_VIEW } : view;
  useApp.setState((st) => ({ mapViews: { ...st.mapViews, [datasetId]: { ...rest, ...(look ? { look } : {}) } } }));
}
