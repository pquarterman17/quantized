// The plot-curve (series) context-action registry (GUI_INTERACTION #8). Its one
// consumer, components/Stage/plotmenu/curveMenu.ts, is lazy (the plot-canvas context menu), so
// this module loads with that menu instead of riding in the entry chunk.

import type { ContextAction } from "./contextActions";
import type { MenuSeries, OrderMove, PlotMenuContext } from "./plotMenu";

// ── plot curve (series) registry ────────────────────────────────────────

export interface CurveActionTarget {
  series: MenuSeries;
  ctx: PlotMenuContext;
  /** Whether any style field on this series has been overridden — gates
   *  "Reset series style". */
  overridden: boolean;
}

/** The "Order" submenu: under / over, one step or all the way. */
export const orderActions: ContextAction<CurveActionTarget>[] = (
  [
    ["front", "Bring to front", 1],
    ["back", "Send to back", -1],
    ["forward", "Forward", 1],
    ["backward", "Backward", -1],
  ] as const satisfies readonly (readonly [OrderMove, string, -1 | 1])[]
).map(([move, label, dir]) => ({
  id: `curve.${move}`,
  label,
  enabled: (t: CurveActionTarget) => t.ctx.canMoveSeries(t.series.channel, dir),
  disabledReason: () => (dir === 1 ? "Already drawn last (on top)." : "Already drawn first (lowest)."),
  run: (t: CurveActionTarget) => t.ctx.order(t.series.channel, move),
}));

export const curveActions: ContextAction<CurveActionTarget>[] = [
  { id: "curve.rename", label: "Rename…", run: (t) => t.ctx.rename(t.series.channel) },
  {
    id: "curve.toggleHidden",
    label: (t) => (t.series.hidden ? "Show" : "Hide"),
    enabled: (t) => t.series.hidden || t.ctx.canHide,
    disabledReason: () => "It is the only visible curve.", // N1
    run: (t) => t.ctx.toggleHidden(t.series.channel),
  },
  {
    id: "curve.toggleY2",
    label: "Right Y axis",
    checked: (t) => t.series.onY2,
    run: (t) => t.ctx.toggleY2(t.series.channel),
  },
  ...orderActions,
  {
    id: "curve.resetStyle",
    label: "Reset to defaults",
    hidden: (t) => !t.overridden,
    run: (t) => t.ctx.resetStyle(t.series.channel),
  },
];
