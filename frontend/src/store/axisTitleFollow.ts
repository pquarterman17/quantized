// An axis title follows its plot (F-503): when the plotted columns of the focused window change (a column plotted instead,
// hidden, removed, renamed or moved, an edited sheet) and the axis title is the OWN name of the column that named the axis
// (`lib/axisTitleOwn.ts`), it becomes the own name of the column that names it now. A title that says anything else was
// typed and stays. Stateless: it reads the previous and the next state of the store, nothing is remembered, so it works
// after a save and reopen and on a page an older build applied. The write is a plain `setState` (no undo step: the change it
// follows recorded its own, and an undo restores the old columns and the old title together, which are in step).
//
// Not applied: on a window switch or a load (the plot is another one), and when the title itself changed in the same step.
// A panel page keeps each panel's title as the page applied it: its panels' columns are not edited through these fields.
//
// Installed by loading this module (main.tsx); lazy, so nothing eager pays for the rule.

import { channelName, followedTitle, xColumnName, type ColName } from "../lib/axisTitleOwn";
import type { AppState } from "./useApp";
import { useApp } from "./useApp";

type Axis = "x" | "y" | "y2";
const FIELD = { x: "xAxisLabel", y: "yAxisLabel", y2: "y2AxisLabel" } as const;

/** The column that names `axis` in `s`: the first drawn curve on it (the sheet's X for the bottom axis). */
export function firstColumn(s: AppState, axis: Axis): ColName | null {
  const ds = s.datasets.find((d) => d.id === s.activeId);
  if (!ds || ds.pending) return null;
  if (axis === "x") return xColumnName(ds, s.xKey);
  const hidden = new Set(s.hiddenChannels ?? []);
  const onY2 = new Set(s.y2Keys ?? []);
  const plotted = s.yKeys ?? ds.data.labels.map((_, i) => i);
  const first = plotted.find((k) => !hidden.has(k) && onY2.has(k) === (axis === "y2"));
  return first === undefined ? null : channelName(ds, first);
}

export function followTitles(s: AppState, prev: AppState): void {
  if (s.focusedWindowId !== prev.focusedWindowId || s.activeId !== prev.activeId) return;
  if (s.xKey === prev.xKey && s.yKeys === prev.yKeys && s.y2Keys === prev.y2Keys && s.hiddenChannels === prev.hiddenChannels && s.datasets === prev.datasets) return;
  const patch: Partial<Pick<AppState, "xAxisLabel" | "yAxisLabel" | "y2AxisLabel">> = {};
  for (const axis of ["x", "y", "y2"] as const) {
    const f = FIELD[axis];
    if (s[f] !== prev[f]) continue;
    const to = followedTitle(s[f] ?? "", firstColumn(prev, axis), firstColumn(s, axis));
    if (to !== null) patch[f] = to;
  }
  if (Object.keys(patch).length) useApp.setState(patch);
}

let installed = false;
export function installAxisTitleFollow(): void {
  if (installed) return;
  installed = true;
  useApp.subscribe(followTitles);
}
