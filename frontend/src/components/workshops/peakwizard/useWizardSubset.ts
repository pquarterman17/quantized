// The Peak analyzer's subset range, as its rows are read (split out of usePeakWizard.ts). The range
// lives on the window's own analysis-selection item (slot "peakwizard") and is edited by the shared
// range section; this hook seeds that slot on mount (a fresh open starts on the whole data) and
// returns the chosen range for the active worksheet, or null for the whole data. The memo keeps the
// identity stable while the range is unchanged, so the segment is not recomputed by a re-seed.

import { useMemo } from "react";

import { useToolAnalysisSelection } from "../analysisselection/useToolAnalysisSelection";
import type { WizardSubset } from "./wizardSegment";

export function useWizardSubset(activeId: string | undefined): WizardSubset | null {
  const slot = useToolAnalysisSelection("peakwizard");
  const item = slot?.items.find((entry) => entry.datasetId === activeId) ?? null;
  const rangeKey = item ? JSON.stringify([item.range, item.rowRange, item.rowIds]) : "";
  return useMemo(
    () => (item && (item.range !== null || item.rowRange || item.rowIds !== null) ? { range: item.range, rowRange: item.rowRange, rowIds: item.rowIds } : null),
    // eslint-disable-next-line react-hooks/exhaustive-deps -- rangeKey is every field of `item` this reads
    [rangeKey],
  );
}
