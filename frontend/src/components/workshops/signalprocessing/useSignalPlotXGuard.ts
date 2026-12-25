// The signal tools read the worksheet's own X column (`data.time`). A drag, "Use visible range" and the plot-read offers
// give PLOT-X values, so they are disabled (with the reason naming both columns) when the plot's X is not that column:
// a picked X column or another worksheet plotted (X and Y exchanged is the range section's own rule). Built on the shared analysisselection/plotXGuard.

import type { Dataset } from "../../../lib/types";
import { useApp } from "../../../store/useApp";
import { columnName, plotXMismatch } from "../analysisselection/plotXGuard";

export function useSignalPlotXGuard(sheet: Dataset | null): { dragDisabled?: string; xName?: string } {
  const activeId = useApp((s) => s.activeId);
  const plotXKey = useApp((s) => s.xKey);
  const plotted = useApp((s) => s.datasets.find((d) => d.id === s.activeId));
  if (!sheet) return {};
  const xName = columnName(sheet, null);
  if (activeId !== sheet.id) return { xName, dragDisabled: `the graph shows ${plotted?.name ?? "another worksheet"}, this tool reads ${sheet.name} (X: ${xName})` };
  return { xName, dragDisabled: plotXMismatch(sheet, null, plotXKey) };
}
