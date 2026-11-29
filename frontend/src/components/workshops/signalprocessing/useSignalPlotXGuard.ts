// The signal tools read the worksheet's own X column (`data.time`). A drag, "Use visible range" and the plot-read offers
// give PLOT-X values, so they are disabled (with the reason naming both columns) when the plot's X is not that column:
// a picked X column, X and Y exchanged, or another worksheet plotted. Built on the shared analysisselection/plotXGuard.

import type { Dataset } from "../../../lib/types";
import { useApp } from "../../../store/useApp";
import { columnName, plotXMismatch } from "../analysisselection/plotXGuard";

export function useSignalPlotXGuard(sheet: Dataset | null): { dragDisabled?: string; xName?: string } {
  const activeId = useApp((s) => s.activeId);
  const plotXKey = useApp((s) => s.xKey);
  const exchanged = useApp((s) => s.exchangeXY);
  const plotted = useApp((s) => s.datasets.find((d) => d.id === s.activeId));
  if (!sheet) return {};
  const xName = columnName(sheet, null);
  if (activeId !== sheet.id) return { xName, dragDisabled: `the plot shows ${plotted?.name ?? "another worksheet"}, this tool reads ${sheet.name} (X: ${xName})` };
  if (exchanged) return { xName, dragDisabled: `the plot has X and Y exchanged, this tool reads ${xName} as X` };
  return { xName, dragDisabled: plotXMismatch(sheet, null, plotXKey) };
}
