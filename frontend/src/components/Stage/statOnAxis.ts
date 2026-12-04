// Restating a draw's raw groups on its category axis for the export (split out of `statStageExport.ts`, on the
// 500-line ceiling).

import type { AxisSlot } from "../../lib/groupAxis";

/** Restate raw groups on the draw's axis (P2.6 box 2): one entry per AXIS
 *  slot, an empty slot as `[]` (the backend keeps its tick and marks it
 *  `n=0`), under the SLOT labels — the same ones the screen relabelled its
 *  groups to — plus where the connect-means line must lift (`breaks`: a
 *  hidden empty level sat before that slot). Returns null — keep the groups
 *  as they are — when there is no axis or it does not place exactly these
 *  groups in order. A stale draw never gets here with slots: the stage only
 *  decorates draws computed for the current picks (`useStatStageDraws`). */
export function onAxis<T>(
  slots: readonly AxisSlot[] | null | undefined,
  perGroup: readonly T[],
  empty: T,
): { labels: string[]; values: T[]; breaks: boolean[] } | null {
  if (!slots) return null;
  const filled = slots.filter((s) => s.group !== null);
  if (filled.length !== perGroup.length || filled.some((s, i) => s.group !== i)) return null;
  return {
    labels: slots.map((s) => s.label),
    values: slots.map((s) => (s.group === null ? empty : perGroup[s.group])),
    breaks: slots.map((s) => s.gapBefore === true),
  };
}
