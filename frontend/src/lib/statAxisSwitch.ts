// Switching a window between an X-Y plot and a statistics plot: the range, the major step and the typed axis titles are
// settings of ONE plot's quantities, so they do not travel to the other plot (an X-Y range on a box plot's value axis
// would be a range of a different quantity). Each side keeps its own in memory, per window, and gets it back on the way
// back; the first visit starts blank. The look settings (grid, number format, frame, sizes, reversed) are carried.
// Tiny on purpose: the store calls it eagerly (the bundle budget counts every byte of it).

import type { PlotView } from "./plotview";

type Kept = Pick<PlotView, "xLim" | "yLim" | "xStep" | "yStep" | "xAxisLabel" | "yAxisLabel">;

const KEYS = ["xLim", "yLim", "xStep", "yStep", "xAxisLabel", "yAxisLabel"];
const kept = new Map<string, unknown>();

/** The fields to write when the window's `statMode` becomes `to` (nothing when it already is). */
export function swapAxes(state: object, to: boolean): Partial<Kept> {
  const s = state as Record<string, unknown>;
  if (s.statMode === to) return {};
  const id = String(s.focusedWindowId);
  kept.set(id + !to, Object.fromEntries(KEYS.map((k) => [k, s[k]])));
  return (kept.get(id + to) ?? Object.fromEntries(KEYS.map((k) => [k, k.endsWith("l") ? "" : null]))) as Partial<Kept>;
}
