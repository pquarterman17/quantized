// The map's pickable columns and its X/Y/Z picks (figures-audit #13), moved
// out of MapStage.tsx (its 400-line component ceiling). The pickers choose
// among EVERY file column, the first (axis) column included (`mapColumns`);
// a parser 2-D map keeps its own channels, which its cut/ROI tools index.
// The picks reset per dataset to the grid-like X/Y columns and the first
// value after them (`defaultMapKeys`), and stay local to this map view.

import { useEffect, useMemo, useRef, useState } from "react";

import { defaultMapKeys, mapColumns } from "../../lib/mapdataFetch";
import type { Dataset } from "../../lib/types";

export type MapKeys = [number, number, number];

/** Where column `k` of `was` is in `now`: the same index under the same label, else the one column carrying it, else -1. */
function followColumn(was: readonly string[], now: readonly string[], k: number): number {
  const label = was[k];
  if (label === undefined) return -1;
  if (now[k] === label) return k;
  const at = now.indexOf(label);
  return at === now.lastIndexOf(label) ? at : -1;
}

export function useMapColumnPicks(active: Dataset | null) {
  const [keys, setKeys] = useState<MapKeys>([0, 1, 2]);
  const mapActive = useMemo(
    () => (active ? { ...active, data: mapColumns(active.data) } : null),
    [active],
  );
  // Reset per DATASET, not per data edit. A changed column list (delete, insert, reimport) moves each pick to where
  // its label now is, else back to the defaults: a kept index would name another column, or none.
  const seen = useRef<{ id?: string; labels?: string[]; names: string[] }>({ names: [] });
  useEffect(() => {
    const was = seen.current;
    if (was.id === active?.id && was.labels === active?.data.labels) return;
    const names = mapActive?.data.labels ?? [];
    seen.current = { id: active?.id, labels: active?.data.labels, names };
    const defaults: MapKeys = active ? defaultMapKeys(active.data) : [0, 1, 2];
    if (was.id !== active?.id) return setKeys(defaults);
    setKeys((keys) => {
      const next = keys.map((k) => followColumn(was.names, names, k));
      if (next.some((k) => k < 0)) return defaults;
      return next.every((k, i) => k === keys[i]) ? keys : (next as MapKeys);
    });
  }, [active, mapActive]);
  return { mapActive, keys, setKeys };
}
