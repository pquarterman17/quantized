// Saving a range set by a gesture on an axis. It writes the same view fields
// the Axis popup writes (and, on an imported page's panel, calls the popup's own
// `commitPanelAxes`), as ONE Ctrl+Z step that is also a "Previous view" step
// like every other zoom. Lazy: only the gesture chunk imports it.

import { openFigureDialog, type AxisId } from "./figureDialogs";
import { markNavUndoable } from "./historyNav";
import { pairViewStep, recordPairedView } from "./historyPair";
import { useApp } from "./useApp";
import { axisDraft } from "../lib/axisDialogModel";
import type { AxisDomain } from "../lib/axisGesture";
import { drawableRules, type ScrollAxisName } from "../lib/axisScrollAxes";
import { editExtraYAxes } from "../lib/multiYCommands";
import type { HalfLim } from "../lib/axisLim";
import { commitPanelAxes } from "../lib/panelAxisCommit";
import { panelContext } from "../lib/panelScope";
import { navigationView } from "../lib/plotview";
import type { PlotViewBounds } from "../lib/uplotTools";

export type AxisVerb = "pan" | "zoom" | "autoscale";
type Range = [number, number] | null;

const AXIS_NAME = (key: string) => (key === "x" ? "X" : key.toUpperCase());

/** What the focused view's axis `key` can hold. */
export function viewDomain(key: string): AxisDomain {
  const rule = drawableRules(useApp.getState(), [key as ScrollAxisName])[key];
  return rule === true ? "positive" : rule === "fraction" ? "fraction" : rule ? "percent" : "any"; // probit and logit read in percent
}

/** The title the user gave axis `key`, or "". */
export function viewAxisTitle(key: string): string {
  const s = useApp.getState();
  return key === "x" ? s.xAxisLabel : key === "y" ? s.yAxisLabel : key === "y2" ? s.y2AxisLabel : "";
}

/** The settings a double-click on the axis opens: the Axis popup (on an imported panel, that panel's). */
export function openViewAxis(key: string, panel?: string): void {
  if (panel !== undefined) return openFigureDialog({ kind: "axis", axis: key as AxisId, scope: { panel } });
  if (key === "x" || key === "y" || key === "y2") return openFigureDialog({ kind: "axis", axis: key });
  void editExtraYAxes(useApp.getState, Number(key.slice(1)) - 3);
}

/** The saved limit of axis `key`. */
function savedLim(key: string): HalfLim | null {
  const s = useApp.getState();
  if (key === "x") return s.xLim;
  if (key === "y") return s.yLim;
  if (key === "y2") return s.y2Lim;
  return s.yAxes[Number(key.slice(1)) - 3]?.lim ?? null;
}

/** Commit `range` (ascending, or null = auto) on the focused view's axis `key`. `held` is what the plot shows now:
 *  moving X pins the auto Y axes to it (as the plot-area zoom does), so a later redraw or export does not re-fit them.
 *  A stored descending pair (a reversed axis) stays descending. */
export function commitViewAxis(key: string, range: Range, verb: AxisVerb, held: PlotViewBounds | null): void {
  const s = useApp.getState();
  const old = savedLim(key);
  const next: Range = range && old && old[0] !== null && old[1] !== null && old[0] > old[1] ? [range[1], range[0]] : range;
  const n = Number(key.slice(1));
  const extra = key !== "x" && key !== "y" && key !== "y2";
  const before = {
    xLim: s.xLim,
    yLim: s.yLim,
    ...(s.y2Lim || key === "y2" || held?.y2Lim ? { y2Lim: s.y2Lim } : {}),
    ...(extra || held?.yN ? { yN: Object.fromEntries(s.yAxes.map((a, i) => [i + 3, a.lim as [number, number] | null])) } : {}),
  };
  const after = { ...before };
  if (key === "x") after.xLim = next;
  else if (key === "y") after.yLim = next;
  else if (key === "y2") after.y2Lim = next as [number, number] | null;
  else after.yN = { ...after.yN, [n]: next };
  if (key === "x" && range && held) {
    after.yLim ??= held.yLim;
    if (held.y2Lim) after.y2Lim ??= held.y2Lim;
    if (held.yN) after.yN = Object.fromEntries(Object.entries(after.yN ?? {}).map(([i, lim]) => [i, lim ?? held.yN![Number(i)] ?? null]));
  }
  if (JSON.stringify(after) === JSON.stringify(before)) return;
  s.recordHistory(`${verb} ${AXIS_NAME(key)} axis`);
  const entry = useApp.getState().history.at(-1);
  const viewTop = useApp.getState().viewHistory.at(-1);
  recordPairedView(() => s.recordView(before, after));
  const step = useApp.getState().viewHistory.at(-1);
  if (entry && step && step !== viewTop) pairViewStep(entry.snapshot, step);
  // Back view clears both tick steps; the axis that did not move keeps its own.
  if (key !== "x" && s.xStep != null) useApp.setState({ xStep: s.xStep });
  if (key !== "y" && s.yStep != null) useApp.setState({ yStep: s.yStep });
  if (entry) markNavUndoable(entry.snapshot, navigationView(useApp.getState()));
  useApp.getState().setStatus(verb === "autoscale" ? `${AXIS_NAME(key)} axis autoscaled` : `${AXIS_NAME(key)} axis range set (Ctrl+Z undoes it)`);
}

/** Commit on one panel of an imported page, through the panel Axis popup's own action. A panel that FOLLOWS another on
 *  this axis moves its source (the range is taken back through the link), so the linked panels stay together.
 *  Returns what to announce where the caller's own words would be wrong: a panel has no autoscale, its auto is the
 *  import's range. */
export function commitSpatialAxis(panelKey: string, axis: "x" | "y", range: Range): string | undefined {
  let key = panelKey;
  let next = range;
  for (let hops = 0; hops < 16; hops++) {
    const link = panelContext(useApp.getState(), key)?.own?.links?.[axis];
    if (!link) break;
    if (next) {
      const [f, o] = [link.factor ?? 1, link.offset ?? 0];
      const back = [(next[0] - o) / f, (next[1] - o) / f];
      next = [Math.min(...back), Math.max(...back)];
    }
    key = link.to;
  }
  const ctx = panelContext(useApp.getState(), key);
  if (!ctx) return;
  const had = ctx.own?.[`${axis}Lim`] !== undefined;
  const draft = { ...axisDraft(ctx.view, axis), from: next ? String(next[0]) : "", to: next ? String(next[1]) : "" };
  const done = commitPanelAxes(key, { [axis]: draft }, ctx.grid);
  if (!done.ok) {
    useApp.getState().setStatus(done.reason);
    return done.reason;
  }
  return range ? undefined : `${AXIS_NAME(axis)} axis ${had ? "back to" : "already at"} the imported range`;
}
