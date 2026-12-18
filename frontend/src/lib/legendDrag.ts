// Legend-row drag state and the pure reorder step. A dragover cannot read the dataTransfer payload, so a drag that
// starts on a legend row is also remembered here (set on dragstart, cleared on dragend): the drop targets that
// must decide early (is this a reorder, a re-axis, a move to another plot?) ask `legendDrag()`.

/** What a legend-row drag carries besides its CHANNEL_DND payload. */
export interface LegendDragState {
  datasetId: string;
  channel: number;
  /** The plot window the row belongs to (absent for a drag that has no window of its own). */
  windowId?: string;
}

let current: LegendDragState | null = null;
const listeners = new Set<() => void>();

const clear = () => {
  if (!current) return;
  current = null;
  listeners.forEach((l) => l());
};

export const legendDrag = (): LegendDragState | null => current;

export function beginLegendDrag(state: LegendDragState): void {
  current = state;
  document.addEventListener("dragend", clear, { once: true });
  if (state.windowId) void import("../components/windows/legendMoveDrop").then((m) => m.armMoveDrop()); // another window can take the curve
  listeners.forEach((l) => l());
}
export const endLegendDrag = clear;

/** Subscribe to begin/end of a legend drag (for the "Move"/"Copy" feedback). */
export function onLegendDragChange(l: () => void): () => void {
  listeners.add(l);
  return () => void listeners.delete(l);
}

/** `order` with `channel` moved next to `target` (before it, or after it). null = nothing would change. */
export function moveInOrder(order: number[], channel: number, target: number, after: boolean): number[] | null {
  if (channel === target || !order.includes(channel) || !order.includes(target)) return null;
  const rest = order.filter((c) => c !== channel);
  rest.splice(rest.indexOf(target) + (after ? 1 : 0), 0, channel);
  return rest.every((c, k) => c === order[k]) ? null : rest;
}
