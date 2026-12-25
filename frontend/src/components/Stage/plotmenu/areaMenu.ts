// The right-click menu of the empty plot area: the graph's own commands. Axis
// commands are on the axis menu, curve commands on the curve menu, legend
// commands on the legend menu.

import type { ContextMenuItem } from "../../overlays/ContextMenu";
import { joinGroups, submenuItem } from "../../Library/rowMenuGroups";
import type { PlotMenuContext } from "../../../lib/plotMenu";
import { hasPickedPoints, peakRangeRow, pointRows } from "./pointsMenu";
import { formatShortcut, isMacPlatform } from "../../../lib/shortcutFormat";

const key = (chord: string) => formatShortcut(chord, isMacPlatform());
const row = (label: string, run: (() => void) | undefined): ContextMenuItem[] => (run ? [{ label, run }] : []);

export function areaMenu(ctx: PlotMenuContext): ContextMenuItem[] {
  const ex = ctx.exchange;
  const { insert, analyze } = ctx;
  return joinGroups(
    [
      { label: "Copy figure", run: ctx.copyFigure, shortcutLabel: key("⌘J") },
      ...submenuItem("Copy as", [
        ...row("Vector", ctx.copyFigureSvg),
        ...row("Image", ctx.copyFigure),
        ...row("Screen image", ctx.copyImage),
        ...row("Data, tab-separated", ctx.copyData),
      ]),
      ...row("Export figure…", ctx.exportFigure),
      ...row("Add to report…", ctx.sendToReport),
    ],
    [
      { label: "Autoscale", run: ctx.resetView, shortcutLabel: "A" },
      ...(ctx.previousView ? [{ label: "Previous view", run: ctx.previousView, shortcutLabel: key("⌥←") }] : []),
      // Check rows named for the thing, not the action: "Hide grid ✓" read as "the grid is hidden".
      { label: "Grid lines", run: () => ctx.setShowGrid(!ctx.showGrid), checked: ctx.showGrid },
      { label: "Legend", run: () => ctx.setShowLegend(!ctx.showLegend), checked: ctx.showLegend },
    ],
    [
      ...row("Add text here…", ctx.addTextHere),
      ...submenuItem("Insert", [
        ...row("Title", insert.title),
        ...row("Reference line here", insert.refLine),
        ...row("Shaded region", insert.shade),
        ...row("Arrow", insert.arrow),
        ...row("Inset graph…", insert.inset),
      ]),
      ...submenuItem("Format", [
        ...row("Format axes…", ctx.formatAxes),
        ...row("Format legend…", ctx.legendFormat),
        ...row("Color gradient…", ctx.colorGradient),
        ...(ex ? [{ label: "Exchange X and Y axes", run: ex.toggle, checked: ex.on, disabled: !!ex.blocker, title: ex.blocker }] : []),
        ...row("Paste format, choose parts…", ctx.pasteFormatParts),
      ]),
      ...row("Graph data…", ctx.layerContents),
    ],
    [
      ...(hasPickedPoints(ctx) ? submenuItem("Points", pointRows(ctx)) : []),
      ...submenuItem("Analyze", [
        { label: "Curve fit…", run: analyze.curveFit, shortcutLabel: "F" },
        { label: "Find peaks…", run: analyze.findPeaks, shortcutLabel: "P" },
        { label: "Baseline / background…", run: analyze.baseline },
        { label: "Integrate", run: analyze.integrate, shortcutLabel: "I" },
        { label: "Region statistics", run: analyze.regionStats },
        peakRangeRow(ctx),
      ]),
    ],
  );
}
