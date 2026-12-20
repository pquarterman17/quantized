// Which way the Peak analyzer's peaks point for the dataset it works on: its recipe's "Peaks point" (Automatic
// by default) read against the Y column the wizard analyses. One answer for every step (baseline, find, fit,
// integrate) so they cannot disagree.

import { useMemo } from "react";

import { resolvePeakDirection, type DirectionChoice, type PeakPoint } from "../../../lib/peakDirection";
import type { Dataset } from "../../../lib/types";

export function useWizardDirection(active: Dataset | null, yKey: number | null, point: PeakPoint | undefined): DirectionChoice {
  const data = active?.data;
  return useMemo(() => resolvePeakDirection(point, data, yKey), [point, data, yKey]);
}
