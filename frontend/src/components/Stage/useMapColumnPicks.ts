// The map's pickable columns and its X/Y/Z picks (figures-audit #13), moved
// out of MapStage.tsx (its 400-line component ceiling). The pickers choose
// among EVERY file column, the first (axis) column included (`mapColumns`);
// a parser 2-D map keeps its own channels, which its cut/ROI tools index.
// The picks reset per dataset to the grid-like X/Y columns and the first
// value after them (`defaultMapKeys`), and stay local to this map view.

import { useEffect, useMemo, useRef, useState } from "react";

import { defaultMapKeys, mapColumns } from "../../lib/mapdataFetch";
import { measuredAnalysisData } from "../../lib/measuredCut";
import type { Dataset } from "../../lib/types";
import { followColumn } from "../workshops/useFollowColumnPicks";

export type MapKeys = [number, number, number];

export function useMapColumnPicks(active: Dataset | null) {
  const [keys, setKeys] = useState<MapKeys>([0, 1, 2]);
  const mapActive = useMemo(
    // Scattered points are gridded from the rows an analysis reads: an excluded or filtered-out point must not shape the surface. A
    // measured 2-D map stays whole, as its cuts and regions index the grid.
    () => (active ? { ...active, data: mapColumns(active.data.metadata["is2D"] === true ? active.data : measuredAnalysisData(active) ?? active.data) } : null),
    [active],
  );
  // Reset per DATASET, not per data edit. When the column list changes, each pick follows its column (rename,
  // move, insert, delete of another); only a pick whose own column is gone sends all three back to the defaults.
  const seen = useRef<{ id?: string; labels: readonly string[]; offset: number }>({ labels: [], offset: 0 });
  useEffect(() => {
    const was = seen.current;
    const labels = active?.data.labels ?? [];
    if (was.id === active?.id && was.labels === active?.data.labels) return;
    // `mapColumns` puts the X column first, so key k is data column k - 1; a parser 2-D map adds none.
    const offset = active && active.data.metadata["is2D"] !== true ? 1 : 0;
    seen.current = { id: active?.id, labels, offset };
    const defaults: MapKeys = active ? defaultMapKeys(active.data) : [0, 1, 2];
    if (was.id !== active?.id || was.offset !== offset) return setKeys(defaults);
    setKeys((keys) => {
      const next = keys.map((k) => {
        const col = followColumn(was.labels, labels, k - offset);
        return col === null || col >= labels.length ? null : col + offset;
      });
      if (next.some((k) => k === null)) return defaults;
      return next.every((k, i) => k === keys[i]) ? keys : (next as MapKeys);
    });
  }, [active]);
  return { mapActive, keys, setKeys };
}
