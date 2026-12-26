// The right-click menu of the legend box (a legend row has its own,
// components/Stage/LegendRowMenu.tsx).

import type { ContextMenuItem } from "../../overlays/ContextMenu";
import { choice } from "../../Library/rowMenuGroups";
import type { LegendCorner } from "../../../lib/plotMenu";

const CORNERS: readonly [LegendCorner, string][] = [
  ["auto", "Auto (least crowded)"],
  ["ne", "Top-right"],
  ["nw", "Top-left"],
  ["se", "Bottom-right"],
  ["sw", "Bottom-left"],
];

export interface LegendBoxMenuContext {
  legendPos: LegendCorner;
  legendStatic: boolean;
  setLegendPos: (pos: LegendCorner) => void;
  setLegendStatic: (v: boolean) => void;
  hide: () => void;
  format?: () => void;
}

export function legendBoxMenu(ctx: LegendBoxMenuContext): ContextMenuItem[] {
  return [
    { header: "Legend" },
    {
      label: "Position",
      submenu: CORNERS.map(([value, label]) => choice(label, ctx.legendPos === value, () => ctx.setLegendPos(value))),
    },
    { label: "Hide legend", run: ctx.hide },
    // decode #52: a clean read-only block (Origin apply) vs the full interactive legend.
    { label: "Leave out hidden curves", title: "As Origin draws a legend: a hidden curve gets no row, and rows cannot be clicked or dragged", checked: ctx.legendStatic, run: () => ctx.setLegendStatic(!ctx.legendStatic) },
    ...(ctx.format ? ([{ separator: true }, { label: "Format legend…", run: ctx.format }] as ContextMenuItem[]) : []),
  ];
}
