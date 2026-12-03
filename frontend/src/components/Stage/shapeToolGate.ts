// The Insert tools (Arrow, Line, Rectangle, Ellipse, Text box, Slope, Distance, Angle, Scale bar) draw by a drag on
// the one XY canvas (`PlotViewport`'s shape plugin). A page that is not that canvas takes no drag from them: a
// multi-panel page, a facet or break grid, the Stat and Polar stages and the Plots2 views draw in their own
// components. Before this gate the tool armed anyway, the status line said "drag to draw a line", and the drag then
// zoomed the panels (pass 30 U3). Now it refuses, once, at the one place every arming path passes through
// (`useShapeDraw`: the menu, the palette, the toolbar flyout, a measurement tool). Editing shapes already on such a
// page is a different path and stays open.

import { useApp } from "../../store/useApp";
import type { DrawShapeKind } from "./useShapeDraw";

/** Why the stage on screen takes no Insert tool, or null when it is the XY canvas. */
export function shapeToolBlock(aux: boolean, polar: boolean, stat: boolean, panels: boolean): string | null {
  if (panels) return "this page is drawn as several panels, and the tools cannot draw on them (shapes already on it can still be edited)";
  if (stat) return "the Stat stage draws its own axes";
  if (polar) return "the Polar stage draws its own axes";
  if (aux) return "this view draws its own plot, not the XY canvas";
  return null;
}

const NOUN: Partial<Record<DrawShapeKind, string>> = {
  arrow: "an arrow", line: "a line", rect: "a rectangle", ellipse: "an ellipse", textbox: "a text box",
  slope: "a slope", distance: "a distance", angle: "an angle", scalebar: "a scale bar",
};

/** Disarm the tool and say why on the status line (the message stays: no hint replaces or withdraws it). */
export function refuseShapeTool(kind: DrawShapeKind, why: string): void {
  const s = useApp.getState();
  s.setDrawShapeKind(null);
  s.setStatus(`Can't insert ${NOUN[kind] ?? "this"} here: ${why}.`);
}
