// The Insert tools (Arrow, Line, Rectangle, Ellipse, Text box, Slope, Distance, Angle, Scale bar) draw by a drag on
// the one XY canvas (`PlotViewport`'s shape plugin). A page that is not that canvas takes no drag from them: a
// multi-panel page, a facet or break grid, the Stat and Polar stages and the Plots2 views draw in their own
// components. Before this gate the tool armed anyway, the status line said "drag to draw a line", and the drag then
// zoomed the panels (pass 30 U3). Now it refuses, once, at the one place every arming path passes through
// (`useShapeDraw`: the menu, the palette, the toolbar flyout, a measurement tool). Editing shapes already on such a
// page is a different path and stays open.

import type { DrawShapeKind } from "./useShapeDraw";

/** The statistics modes whose plot has a map from its axes to pixels (`statNoteFrame`): a slot axis or a numeric one. */
const STAT_FLAT = ["box", "violin", "strip", "bar", "histogram", "qq", "cdf"];
/** The part of `PlotView.statPicks` the gate reads. */
export type StatPicksLike = { mode?: string; cols?: { facet?: unknown } | null };
const MEASURES = ["slope", "distance", "angle", "scalebar"];

/** Why a statistics plot takes no `kind` of Insert tool, or null: it draws the other tools on its flat plots (`StatNoteLayer`). */
function statBlock(p: StatPicksLike, kind: DrawShapeKind | undefined): string | null {
  const mode = p.mode ?? "box";
  if (!STAT_FLAT.includes(mode)) return `the ${mode} plot has no axes the tools can stand on`;
  if (p.cols?.facet) return "a faceted plot draws its panels itself";
  const slots = mode !== "histogram" && mode !== "qq" && mode !== "cdf";
  return slots && kind && MEASURES.includes(kind) ? "a category axis has no scale to measure on" : null;
}

/** Why the stage on screen takes no Insert tool, or null when it is the XY canvas (or a flat statistics plot that takes `kind`). */
export function shapeToolBlock(aux: boolean, polar: boolean, stat: false | StatPicksLike, panels: boolean, kind?: DrawShapeKind): string | null {
  if (panels) return "this page is drawn as several panels, and the tools cannot draw on them (shapes already on it can still be edited)";
  if (stat) return statBlock(stat, kind);
  if (polar) return "the Polar stage draws its own axes";
  if (aux) return "this view draws its own plot, not the XY canvas";
  return null;
}

const NOUN: Partial<Record<DrawShapeKind, string>> = {
  arrow: "an arrow", line: "a line", rect: "a rectangle", ellipse: "an ellipse", textbox: "a text box",
  slope: "a slope", distance: "a distance", angle: "an angle", scalebar: "a scale bar",
};

/** The status-line refusal for tool `kind` (the caller disarms the tool and shows it; no hint replaces or withdraws it). */
export const refusalMessage = (kind: DrawShapeKind, why: string): string => `Can't insert ${NOUN[kind] ?? "this"} here: ${why}.`;
