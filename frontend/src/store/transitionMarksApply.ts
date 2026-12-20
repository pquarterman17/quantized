// "Mark on the plot" for a transition temperature: a line, its label and an error band per sweep, as
// ONE undo step, replacing the marks the same worksheet's earlier run left (never stacking them).

import type { RefLine, RegionShade } from "../lib/types";
import { nextPlotObjectId } from "./idSeq";
import { useApp } from "./useApp";

export function applyTransitionMarks(datasetId: string, lines: Omit<RefLine, "id">[], shades: Omit<RegionShade, "id">[]): void {
  useApp.getState().recordHistory("mark transition temperature");
  const group = `transition:${datasetId}`;
  const prefix = `tcband-${datasetId}-`;
  useApp.setState((s) => ({
    refLines: [...s.refLines.filter((l) => l.groupId !== group), ...lines.map((l) => ({ ...l, id: nextPlotObjectId("ref") }))],
    regionShades: [...s.regionShades.filter((r) => !r.id.startsWith(prefix)), ...shades.map((r, k) => ({ ...r, id: `${prefix}${k}` }))],
  }));
}
