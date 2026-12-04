// Write the legends after the first (`PlotView.moreLegends`): lazy-only (the Legend popup, the legend menus, the "New legend" command, a
// box's own drag and Delete), so the writers stay off the entry bundle. Each call is ONE undo step; `readMoreLegends` runs on the way
// in, so a stored list is always a clean one.
import { freshLegendId, MAX_MORE_LEGENDS, moreLegendRefusal, newLegendAt, readMoreLegends, type MoreLegend } from "../lib/moreLegends";
import { readLegendLook } from "../lib/legendLookRead";
import { useApp } from "./useApp";

const list = (): MoreLegend[] => readMoreLegends(useApp.getState().moreLegends);
const put = (next: MoreLegend[]): void => useApp.setState({ moreLegends: next.length ? next : undefined });

/** Why "New legend" cannot run on the focused plot, or null. */
export const newLegendRefusal = (): string | null => {
  const s = useApp.getState();
  return moreLegendRefusal(s) ?? (list().length >= MAX_MORE_LEGENDS ? `A plot holds at most ${MAX_MORE_LEGENDS} more legends.` : null);
};

/** A new box listing `channels`. They leave the first legend's rows (the first keeps the rest): one step. Returns the new id. */
export function addMoreLegend(channels: number[], takeFromFirst = true): string | null {
  if (newLegendRefusal() || channels.length === 0) return null;
  const s = useApp.getState();
  const was = list();
  const id = freshLegendId(was);
  s.recordHistory("new legend");
  const first = readLegendLook(s.legendLook);
  put([...was, { id, at: newLegendAt(was.length), rows: channels }]);
  if (takeFromFirst) useApp.setState({ legendLook: readLegendLook({ ...first, hide: [...new Set([...(first?.hide ?? []), ...channels])] }) });
  return id;
}

/** Change one box (`recordHistory: false` for the middle of a drag, which took its step at the first move). */
export function patchMoreLegend(id: string, patch: Partial<Omit<MoreLegend, "id">>, step: string | false = "format legend"): void {
  const was = list();
  if (!was.some((m) => m.id === id)) return;
  if (step) useApp.getState().recordHistory(step);
  put(readMoreLegends(was.map((m) => (m.id === id ? { ...m, ...patch } : m))));
}

export function removeMoreLegend(id: string): void {
  const was = list();
  if (!was.some((m) => m.id === id)) return;
  useApp.getState().recordHistory("delete legend");
  put(was.filter((m) => m.id !== id));
}
