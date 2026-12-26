// An X or Y range typed in the Inspector is a view change like a zoom (as one typed from the plot's menu already is): one
// view step, so Ctrl+Z and Previous view take it back rather than whatever came before it. Lazy, with the Inspector.

import type { HalfLim } from "../lib/axisLim";
import { useApp } from "./useApp";

export function commitTypedLim(axis: "x" | "y", lim: HalfLim | null): void {
  const s = useApp.getState();
  const before = { xLim: s.xLim, yLim: s.yLim };
  s.recordView(before, { ...before, [`${axis}Lim`]: lim });
  // The axis that was not typed keeps its tick step.
  useApp.setState(axis === "x" ? { yStep: s.yStep } : { xStep: s.xStep });
}
