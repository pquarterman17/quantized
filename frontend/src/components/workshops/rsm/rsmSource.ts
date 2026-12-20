// Which worksheet the RSM window works on. Normally the active one; but every
// cut the window takes lands as the new active sheet, and a cut is not a map,
// so the window used to go dead after the first cut (peaks gone, the second cut
// refused). The map the window was working on stays its source while the sheet
// still exists AND the active sheet is an output computed from it (exact
// provenance from the analysis results, not "any sheet picked afterwards": a
// different file chosen on purpose is a different source).

import { useRef } from "react";

import type { Dataset } from "../../../lib/types";
import { useActiveDataset, useApp } from "../../../store/useApp";

/** A dataset is an RSM when the 2D parser flagged it and Q-space is present. */
export function isRsmDataset(ds: Dataset | null): boolean {
  if (!ds) return false;
  const is2d = ds.data.metadata?.["is2D"] === true;
  return is2d && ds.data.labels.includes("Qx") && ds.data.labels.includes("Qz");
}

export function useRsmSource(): Dataset | null {
  const active = useActiveDataset();
  const datasets = useApp((s) => s.datasets);
  const results = useApp((s) => s.analysisResults);
  const lastMap = useRef<string | null>(null);
  if (!active) return null;
  if (isRsmDataset(active)) {
    lastMap.current = active.id;
    return active;
  }
  const mapId = lastMap.current;
  if (!mapId) return active;
  const map = datasets.find((d) => d.id === mapId);
  if (!map || !isRsmDataset(map)) return active;
  const fromMap = results.some(
    (r) => r.sources.some((s) => s.datasetId === mapId) && r.outputs.some((o) => o.datasetId === active.id),
  );
  return fromMap ? map : active;
}
