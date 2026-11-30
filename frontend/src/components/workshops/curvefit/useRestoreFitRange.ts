// Reopening Curve Fit on a saved fit (its "Edit / rerun…", or the window opened on a
// fitted sheet): the range it was fitted over comes back once per worksheet, so the
// shown fit is current and a re-run fits the same subset. Never again after that:
// "Whole data" then stays whole. (Curve Fit's own rule, #1292; the other analyses
// start on the whole data unless a saved result's rerun seeds the range.)

import { useEffect, useRef } from "react";

import { recordedRowsMoved } from "../../../lib/recordedRangeShift";
import type { Dataset } from "../../../lib/types";
import { toolSelectionOf, useAnalysisSelection } from "../../../store/analysisSelection";

/** The picked rows a saved fit recorded: null when it recorded none, "unreadable" when they are not whole in-range rows. */
function savedPicks(value: unknown, rows: number): number[] | null | "unreadable" {
  if (value === undefined) return null;
  const ok = Array.isArray(value) && value.length > 0 && value.every((r) => Number.isInteger(r) && r >= 0 && r < rows);
  return ok ? [...(value as number[])] : "unreadable";
}

export function useRestoreFitRange(active: Dataset | null): void {
  const selection = useAnalysisSelection((s) => toolSelectionOf(s, "curvefit"));
  const updateItem = useAnalysisSelection((s) => s.updateItem);
  const restored = useRef(new Set<string>());
  const id = active?.id ?? null;
  const item = id ? selection?.items.find((entry) => entry.datasetId === id) ?? null : null;
  const items = selection?.items.length ?? 0;
  const saved = active?.fitSpec?.fitRange;
  useEffect(() => {
    if (!id || !item || restored.current.has(id)) return;
    restored.current.add(id);
    // A range whose rows were all deleted is never restored as a live range: its recalc refuses with the reason instead.
    if (!saved || item.range || item.rowRange || item.rowIds || recordedRowsMoved(saved)) return;
    const picks = savedPicks(saved.rowIds, active?.data.time.length ?? 0);
    if (picks === "unreadable") return;
    const window = saved.rows && items < 2 ? { rowRange: { from: saved.rows[0], to: saved.rows[1] } }
      : saved.x ? { range: { lo: saved.x[0], hi: saved.x[1], source: "typed" as const } } : {};
    const restorable = "rowRange" in window || "range" in window;
    if (picks && restorable) updateItem(id, { ...window, rowIds: picks }, "curvefit");
    else if (picks) { if (!saved.rows && !saved.x) updateItem(id, { rowIds: picks }, "curvefit"); } // picks alone only when that was the whole record
    else if (restorable) updateItem(id, window, "curvefit");
  });
}
