// The right-click menu of one axis.

import type { ContextMenuItem } from "../../overlays/ContextMenu";
import { joinGroups } from "../../Library/rowMenuGroups";
import type { MenuAxis, PlotMenuContext } from "../../../lib/plotMenu";
import type { AxisScale, TickMode } from "../../../lib/types";

const NAMES: Record<MenuAxis, string> = { x: "X axis", y: "Y axis", y2: "Y2 axis" };
const SCALES: readonly [AxisScale, string][] = [["linear", "Linear"], ["log", "Log"], ["reciprocal", "Reciprocal"]];
const TICKS: readonly [TickMode, string][] = [["auto", "Auto"], ["fixed", "Fixed"], ["sci", "Scientific"], ["eng", "Engineering"]];

export function axisMenu(ctx: PlotMenuContext, axis: MenuAxis): ContextMenuItem[] {
  const { linkAxis, breakAxis } = ctx;
  return joinGroups(
    [
      { header: NAMES[axis] },
      ...SCALES.map(([value, label]): ContextMenuItem => ({ label, radio: true, checked: ctx.scale[axis] === value, run: () => ctx.setScale(axis, value) })),
    ],
    [
      { label: "Autoscale this axis", run: () => ctx.autoscaleAxis(axis) },
      { label: "Set limits…", run: () => ctx.setLimits(axis) },
      { label: "Reverse", checked: ctx.reversed[axis], run: () => ctx.toggleReverse(axis) },
      {
        label: "Tick format",
        submenu: TICKS.map(([value, label]): ContextMenuItem => ({ label, radio: true, checked: ctx.tickMode[axis] === value, run: () => ctx.setTickMode(axis, value) })),
      },
      // The right axis has neither: it follows X links and breaks through its own dialog.
      ...(axis === "y2"
        ? []
        : [
            { label: "Link with…", run: () => linkAxis?.(axis), disabled: !linkAxis, title: linkAxis ? undefined : "Open a second graph window first." },
            ...(breakAxis ? [{ label: "Break…", run: () => breakAxis(axis) }] : []),
          ]),
    ],
    [{ label: "Format axis…", run: () => ctx.axisSettings(axis) }],
  );
}
