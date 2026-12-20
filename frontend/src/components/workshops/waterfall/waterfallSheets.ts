// Which sheets the waterfall export can stack, and what to say when the ticked ones share no channel (S18 A-11: the
// window opened with every item ticked, a graph included, and said only "share no common channel").

import { is2DMap } from "../../../lib/mapdata";
import type { Dataset } from "../../../lib/types";

/** Why a Library item cannot be stacked (a live graph holds curves, not a channel of its own; a map has no single curve), or null. */
export function unstackableReason(d: Pick<Dataset, "data" | "linkedCurves">): string | null {
  if (d.linkedCurves) return "a graph, not a sheet";
  if (is2DMap(d.data)) return "a 2-D map";
  return null;
}

const quoted = (names: readonly string[]): string => {
  const shown = names.slice(0, 3).map((n) => `“${n}”`).join(", ");
  return names.length > 3 ? `${shown} and ${names.length - 3} more` : shown;
};

/** The sentence for ticked sheets with no channel in common: the channel most of them have, and who lacks it. "" when
 *  there is one, or nothing is ticked. */
export function noCommonChannelNote(ticked: readonly Pick<Dataset, "name" | "data">[]): string {
  if (ticked.length === 0) return "";
  const count = new Map<string, number>();
  for (const d of ticked) for (const label of new Set(d.data.labels)) count.set(label, (count.get(label) ?? 0) + 1);
  let best = "";
  let most = 0;
  for (const [label, n] of count) if (n > most) { best = label; most = n; }
  if (most === ticked.length) return "";
  if (most <= 1) return "None of the ticked sheets has a channel in common. Tick sheets that measure the same thing.";
  const lacking = ticked.filter((d) => !d.data.labels.includes(best)).map((d) => d.name);
  return `No channel is in every ticked sheet. “${best}” is in ${most} of ${ticked.length}; ${quoted(lacking)} ${lacking.length === 1 ? "has" : "have"} no “${best}”. Untick ${lacking.length === 1 ? "it" : "them"}.`;
}
