// A drag on the main plot (and "Use visible range", the Live-fit band, the integration region) give PLOT-X
// values. A tool that reads its rows against another column (the Tauc spectrum's own X, a hysteresis
// loop's per-series field, a SIMS depth axis) must not take them: it would select the wrong rows without a
// word. This names the column pair for the range section's `dragDisabled`, or returns undefined when equal.

import type { Dataset } from "../../../lib/types";

/** The display name of column `key` (null = the X / time axis) of `ds`. */
export function columnName(ds: Dataset, key: number | null): string {
  return key === null || key < 0 ? String(ds.data.metadata?.["x_column_name"] ?? "") || "x" : ds.data.labels[key] || `Column ${key + 1}`;
}

/** The tooltip for the plot-driven controls, or undefined when the plot's X is the column the tool reads. */
export function plotXMismatch(ds: Dataset, toolXKey: number | null, plotXKey: number | null): string | undefined {
  const tool = toolXKey !== null && toolXKey < 0 ? null : toolXKey;
  if (tool === plotXKey) return undefined;
  return `the graph's X is ${columnName(ds, plotXKey)}, this tool reads ${columnName(ds, tool)}`;
}
