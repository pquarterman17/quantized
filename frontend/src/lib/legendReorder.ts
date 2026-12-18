// The pure step of a legend-row reorder drag (components/Stage/legendDragTargets.ts).

/** `order` with `channel` moved next to `target` (before it, or after it). null = nothing would change. */
export function moveInOrder(order: number[], channel: number, target: number, after: boolean): number[] | null {
  if (channel === target || !order.includes(channel) || !order.includes(target)) return null;
  const rest = order.filter((c) => c !== channel);
  rest.splice(rest.indexOf(target) + (after ? 1 : 0), 0, channel);
  return rest.every((c, k) => c === order[k]) ? null : rest;
}
