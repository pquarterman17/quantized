// Plot-style commands added by origin gap audit 4, kept beside (not inside)
// commands/plotCommands.ts, which sits at its module ceiling.

import type { Action } from "../store/commands";
import { openFigureDialog } from "../store/figureDialogs";

/** Legend formatting (audit 6 M): the keyboard route to the dialog a legend
 *  double-click opens (show, corner, entry labels, Reset position). */
export const legendFormatCommand: Action = {
  id: "legend-format",
  group: "Plot",
  section: "Layout",
  label: "Format legend…",
  run: () => openFigureDialog({ kind: "legend" }),
};

/** Origin's colour-list / colormap increment (gap audit 4 G1): the dialog is in
 *  the lazy FigureDialogs host. */
export const colorGradientCommand: Action = {
  id: "color-gradient",
  group: "Plot",
  section: "Layout",
  label: "Color gradient…",
  run: () => openFigureDialog({ kind: "colorGradient" }),
};

/** Stack curves (plan item 55, Origin's Stack Lines): the dialog is in the lazy FigureDialogs host. */
export const stackCurvesCommand: Action = {
  id: "stack-curves",
  group: "Plot",
  section: "Layout",
  label: "Offset curves…",
  run: () => openFigureDialog({ kind: "stackCurves" }),
};

/** Paste format (choose parts)... (plan item 42): `run` is the Plot menu's lazy graph-format loader
 *  (commands/plotCommands.ts `graphFormatCommand`), shared with the graph right-click menu. */
export const pasteFormatPartsCommand = (run: () => void): Action => ({
  id: "paste-format-parts",
  group: "Plot",
  section: "Display",
  label: "Paste format, choose parts…",
  run,
});
