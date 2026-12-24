import { useEffect, useEffectEvent, useState } from "react";

import type { AnalysisSelection } from "../../../lib/analysisSelection";
import { RANGE_TOOLS } from "../../../store/analysisRangeSeed";
import { clearSelectionForTool, seedAnalysisSelection, toolSelectionOf, useAnalysisSelection } from "../../../store/analysisSelection";
import { useApp } from "../../../store/useApp";
import { useClearSlotOnClose } from "./useClearSlotOnClose";

/** Return only a seed owned by this tool. A direct menu/shortcut launch gets a
 * fresh snapshot on mount; an Analysis Center launch keeps its reviewed seed. */
export function useToolAnalysisSelection(toolId: string): AnalysisSelection | null {
  // A range tool's range ends with the tool, however its window closes (not only the title-bar close).
  useClearSlotOnClose(RANGE_TOOLS.has(toolId) ? toolId : null);
  const owner = useAnalysisSelection((state) => state.toolId);
  const selection = useAnalysisSelection((state) => state.selection);
  const parked = useAnalysisSelection((state) => state.parked[toolId] ?? null);
  // A direct launch is a live projection of the plot/Library selection, not a
  // reviewed frozen handoff. Keep only the inputs that affect capture in this
  // signature: peak overlays, fit results, annotations, and other app writes
  // must not continuously replace the contract while a tool is running.
  const captureSignature = useApp((state) => JSON.stringify({
    activeId: state.activeId,
    selectedIds: state.selectedIds,
    xKey: state.xKey,
    yKeys: state.yKeys,
    seriesOrder: state.seriesOrder,
    errKeys: state.errKeys,
    selection: state.selection,
    qfitRoi: state.qfitRoi,
    qfitRoiFor: state.qfitRoiFor,
    integral: state.integral,
    mapRoi: state.mapRoi,
    mapRuler: state.mapRuler,
    mapPolygon: state.mapPolygon,
    mapSector: state.mapSector,
    datasets: state.datasets.map((dataset) => ({
      id: dataset.id,
      width: dataset.data.labels.length,
      channelRoles: dataset.channelRoles,
      errorRoles: dataset.errorRoles,
    })),
  }));
  // Seeded by THIS mount (not a stale slot from an earlier open of the tool).
  const [seeded, setSeeded] = useState(false);
  const capture = useEffectEvent(() => {
    const current = useAnalysisSelection.getState();
    if (!seeded) {
      // A direct-launch seed is only valid for that panel mount. Reopening a
      // tool must snapshot today's plot/rows, while explicit Analysis Center,
      // worksheet, and rerun handoffs survive the mount that consumes them.
      if (current.toolId !== toolId || !current.selection || current.selection.source === "tool-default") {
        // A tool's subset range lasts only while the tool is open: a fresh open starts on the whole data.
        clearSelectionForTool(toolId);
        seedAnalysisSelection(toolId, "tool-default");
      }
      setSeeded(true);
    } else if (toolSelectionOf(current, toolId)?.source === "tool-default") {
      // Preserve old direct-tool behavior: changing worksheet or plotted roles
      // while the panel is open immediately changes what the next run means. A
      // window another tool has since taken the slot from refreshes its own copy.
      seedAnalysisSelection(toolId, "tool-default", false, current.toolId !== toolId);
    }
  });
  useEffect(() => capture(), [captureSignature, toolId]);
  // An open window keeps its own selection (and range) while another window owns the slot.
  return owner === toolId ? selection : seeded ? parked : null;
}
