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
  const breakPanels = s.composition?.kind === "break" || !!s.plotWindows.find((w) => w.id === s.focusedWindowId)?.document?.plot.axisBreaks.x?.length;
  return moreLegendRefusal({ ...s, breakPanels }) ?? (list().length >= MAX_MORE_LEGENDS ? `A graph holds at most ${MAX_MORE_LEGENDS} more legends.` : null);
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

/** The first legend's left-out rows once the curves in `released` have left a box: each that no box in `others` lists goes back to the first
 *  legend (a curve a deleted or edited box held alone must not end up in no legend). `undefined` when nothing changes. */
function firstWithBack(released: readonly number[], others: readonly MoreLegend[]): { legendLook: ReturnType<typeof readLegendLook> } | undefined {
  const first = readLegendLook(useApp.getState().legendLook);
  const back = released.filter((c) => first?.hide?.includes(c) && !others.some((o) => o.rows.includes(c)));
  if (!first || back.length === 0) return undefined;
  return { legendLook: readLegendLook({ ...first, hide: first.hide?.filter((c) => !back.includes(c)) }) };
}

/** Change one box (`recordHistory: false` for the middle of a drag, which took its step at the first move). */
export function patchMoreLegend(id: string, patch: Partial<Omit<MoreLegend, "id">>, step: string | false = "format legend"): void {
  const was = list();
  if (!was.some((m) => m.id === id)) return;
  if (step) useApp.getState().recordHistory(step);
  const next = readMoreLegends(was.map((m) => (m.id === id ? { ...m, ...patch } : m)));
  put(next);
  // a curve this box listed alone and no longer lists goes back to the first legend, in the same step
  const old = was.find((m) => m.id === id)!;
  const back = patch.rows ? firstWithBack(old.rows.filter((c) => !patch.rows!.includes(c)), next.filter((m) => m.id !== id)) : undefined;
  if (back) useApp.setState(back);
}

export function removeMoreLegend(id: string): void {
  const was = list();
  if (!was.some((m) => m.id === id)) return;
  useApp.getState().recordHistory("delete legend");
  const rest = was.filter((m) => m.id !== id);
  put(rest);
  // every row no other box lists goes back to the first legend: deleting a box loses no curve from the legends, in the same step
  const back = firstWithBack(was.find((m) => m.id === id)!.rows, rest);
  if (back) useApp.setState(back);
}
