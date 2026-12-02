// The name of the output worksheet the next commit of `tool` on `sourceId` REPLACES (the tool was reopened from its
// committed result and Replace is chosen), or null when a commit adds a new one. For a button label: the same target the
// commit reads (store/toolReopen's replaceTargetFor), so the label never says Replace when the commit would add.

import { replaceTargetFor, useToolReopen } from "../../../store/toolReopen";
import { useApp } from "../../../store/useApp";

export function useReplacingName(tool: string, sourceId: string | undefined): string | null {
  const target = useToolReopen((s) => (sourceId ? replaceTargetFor(s.sessions, tool, sourceId) : undefined));
  return useApp((state) => {
    const outputId = target && state.analysisResults.find((result) => result.id === target)?.outputs[0]?.datasetId;
    return (outputId && state.datasets.find((dataset) => dataset.id === outputId)?.name) || null;
  });
}
