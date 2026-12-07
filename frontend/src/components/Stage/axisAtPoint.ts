// The axis double-click hit test (figures-audit #6), split out of
// AxisDropZones.tsx as a lazy piece for the eager-bundle budget: it only runs
// after a double-click, which then opens the (also lazy) Axis dialog.

import { openRightAxis } from "../../lib/multiYCommands";
import { openFigureDialog, type AxisId, type AxisTab } from "../../store/figureDialogs";
import { useApp } from "../../store/useApp";

type Box = Pick<DOMRect, "left" | "right" | "top" | "bottom">;

/** Figures-audit #6: which axis a double-click at (x, y) landed on -- the
 *  band between the plot area (uPlot's `.u-over`) and the chart's outer
 *  box: below it = X, left = Y, right = Y2 (only when one is drawn). Null
 *  inside the plot area or in a corner. `turned` swaps the gutters. */
export function axisAtPoint(over: Box, root: Box, x: number, y: number, hasY2: boolean, turned = false): AxisId | null {
  if (x < root.left || x > root.right || y < root.top || y > root.bottom) return null;
  const inX = x >= over.left && x <= over.right;
  const inY = y >= over.top && y <= over.bottom;
  // Turned (horizontal bars / Exchange X-Y): Y below, X at the left, Y2 across the top.
  if (turned) return inX && y > over.bottom ? "y" : inY && x < over.left ? "x" : inX && y < over.top && hasY2 ? "y2" : null;
  if (inX && y > over.bottom) return "x";
  if (inY && x < over.left) return "y";
  if (inY && x > over.right && hasY2) return "y2";
  return null;
}

/** True when (x, y) is on the tick labels of some axis: uPlot's `.u-axis` strip is the band of the numbers, between the plot and the axis
 *  title (the title is its own text and is typed in place before a double-click gets here). */
export function onTickLabels(root: Element, x: number, y: number): boolean {
  return [...root.querySelectorAll(".u-axis")].some((el) => {
    const b = el.getBoundingClientRect();
    return b.width > 0 && b.height > 0 && x >= b.left && x <= b.right && y >= b.top && y <= b.bottom;
  });
}

/** Every drawn right-hand axis' left edge, sorted (read here, not in
 *  AxisDropZones.tsx, for the eager bundle; the axes do not move while this
 *  chunk loads). */
export function rightAxisLefts(root: Element, overRight: number): number[] {
  const boxes = [...root.querySelectorAll(".u-axis")].map((el) => el.getBoundingClientRect());
  return boxes.filter((b) => b.width > 0 && b.left >= overRight - 1).map((b) => b.left).sort((a, b) => a - b);
}

/** Every drawn axis' top edge across the TOP of a turned plot (its Y2 and Y3+),
 *  nearest the plot first. */
export function topAxisTops(root: Element, overTop: number): number[] {
  const boxes = [...root.querySelectorAll(".u-axis")].map((el) => el.getBoundingClientRect());
  return boxes.filter((b) => b.height > 0 && b.bottom <= overTop + 1).map((b) => b.top).sort((a, b) => b - a);
}

/** The double-click itself (a number tick label opens the Axis popup on its Tick labels tab, the rest of the band on its first): the X / Y / Y2 Axis dialog, or -- when the graph
 *  has Y3+ axes (gap audit 4 G11) -- the right-hand axis under the pointer,
 *  found from the drawn axes' left edges (`axes`: the chart element, or those
 *  edges already read, sorted). */
export function openAxisAt(over: Box, root: Box, x: number, y: number, hasY2: boolean, axes: Element | readonly number[], turned = false): void {
  const edges = "querySelectorAll" in axes ? (turned ? topAxisTops(axes, over.top) : rightAxisLefts(axes, over.right)) : axes;
  const inY = y >= over.top && y <= over.bottom;
  // Y3+: the axes beside the plot, or -- turned (horizontal bars) -- across its top, innermost first.
  const rank = turned ? edges.filter((top) => top > y).length : Math.max(0, edges.filter((left) => left <= x).length - 1);
  const onExtras = turned ? x >= over.left && x <= over.right && y < over.top && y >= root.top : inY && x > over.right && x <= root.right;
  const tab: AxisTab | undefined = "querySelectorAll" in axes && onTickLabels(axes, x, y) ? "labels" : undefined;
  if (onExtras && edges.length > 0 && openRightAxis(useApp.getState, rank, tab)) return;
  // The band above a plain plot is its top X axis: its numbers open the X axis popup.
  const axis = axisAtPoint(over, root, x, y, hasY2, turned) ?? (!turned && tab && x >= over.left && x <= over.right && y < over.top ? "x" : null);
  if (axis) openFigureDialog({ kind: "axis", axis, ...(tab ? { tab } : {}) });
}
