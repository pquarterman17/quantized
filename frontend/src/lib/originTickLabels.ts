// Origin's "show tick labels" (Axis dialog > Tick Labels > Show) on an imported graph: an axis whose numbers Origin
// hides draws none here, on screen and in the export (F-883). The backend decodes the axes with NO numbers on either
// side as `tick_labels_hidden` (`io/origin_project/opju_tick_labels.py` for `.opju`, `opj_tick_labels.py` for `.opj`, F-1066); the numbers go through the
// axis popup's existing `lines.labels.show` (`lib/axisLines.ts`), which the canvas (`axisLabelsDraw.ts`) and the
// export (`calc/axis_labels.py`) both read, so nothing new is drawn or exported separately. The ticks themselves stay
// as Origin draws them.
//
// Applying a page is a whole-view command (`ORIGIN_FIGURE_AXIS` resets the grid and box the same way): a side Origin
// shows loses an earlier `labels.show`, so a page applied after a hiding one does not inherit its bare axis.

import type { AxisFormat } from "./axisFormat";
import type { AxisLines } from "./axisLines";
import type { OriginFigure } from "./types";

/** The axes of the plot whose numbers Origin hides. */
export interface HiddenLabels {
  x?: boolean;
  y?: boolean;
  y2?: boolean;
}

const hiddenAxes = (fig: OriginFigure): readonly string[] => (fig as OriginFigure & { tick_labels_hidden?: string[] }).tick_labels_hidden ?? [];

/** The hidden axes of a layer, or of a double-Y pair (`upper` is the layer whose Y is the plot's right axis: it hides
 *  the right numbers only when it hides its own Y numbers). */
export function figureHiddenLabels(main: OriginFigure, upper?: OriginFigure | null): HiddenLabels {
  const own = hiddenAxes(main);
  const hidden: HiddenLabels = {};
  if (own.includes("x")) hidden.x = true;
  if (own.includes("y")) hidden.y = true;
  if (upper && hiddenAxes(upper).includes("y")) hidden.y2 = true;
  return hidden;
}

/** `fmt` with its tick numbers hidden (or, when `hidden` is false, shown again as Origin's page asks). */
export function originLabelsFmt(fmt: AxisFormat, hidden: boolean | undefined): AxisFormat {
  const lines: AxisLines | undefined = fmt.lines;
  if (hidden) return { ...fmt, lines: { ...lines, labels: { ...lines?.labels, show: false } } };
  if (lines?.labels?.show !== false) return fmt;
  const { show: _show, ...labels } = lines.labels;
  const { labels: _labels, ...rest } = lines;
  const next: AxisLines = Object.keys(labels).length ? { ...rest, labels } : rest;
  const { lines: _lines, ...fmtRest } = fmt;
  return Object.keys(next).length ? { ...fmtRest, lines: next } : fmtRest;
}
