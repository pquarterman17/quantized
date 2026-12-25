// Draw-order moves on a graph's list of plotted channels (first = underneath).

import type { OrderMove } from "./plotMenu";

export function canReorder(plotted: readonly number[], channel: number, dir: -1 | 1): boolean {
  const i = plotted.indexOf(channel);
  return i >= 0 && i + dir >= 0 && i + dir < plotted.length;
}

/** `plotted` with `channel` moved: one step, or to the top ("front") or bottom ("back"). */
export function reorder(plotted: readonly number[], channel: number, move: OrderMove): number[] {
  const out = plotted.filter((c) => c !== channel);
  const i = plotted.indexOf(channel);
  if (i < 0) return out;
  const to = move === "front" ? out.length : move === "back" ? 0 : move === "forward" ? Math.min(out.length, i + 1) : Math.max(0, i - 1);
  out.splice(to, 0, channel);
  return out;
}
