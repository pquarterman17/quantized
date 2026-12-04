// The types of the labels on one curve's points (wave 53, Origin's data labels of a curve). Types only, so this file is erased from the build;
// the rules (validation, look, slot) are in `lib/pointLabelLayout.ts`, in the one lazy chunk the layout, the painter, the popup and the card share.
// One record per curve in `SeriesStyle.labels`; the plot-wide `PlotView.pointLabels` of older files is the default of every curve without its own.

import type { LabelAvoid } from "./pointLabelAvoid";

export type CurveLabelMode = "off" | "all" | "every" | "selected" | "top";
export type CurveLabelWhat = "column" | "y" | "x" | "xy" | "row";
export type CurveLabelPosition = "above" | "below" | "left" | "right" | "centre";
export type CurveLabelFmt = "auto" | "fixed" | "sci";

/** The record of one curve. `mode: "off"` writes nothing for this curve (even where the plot-wide setting would). A record of an older
 *  file (`PlotView.pointLabels`: key, text, mode, topN, avoid) is one too: `what` absent = a column, never the curve's own. */
export interface CurveLabels {
  mode: CurveLabelMode;
  what?: CurveLabelWhat;
  /** The label column (a channel index) or a text column picked by name, for `what` = "column". */
  key?: number;
  text?: string;
  topN?: number;
  every?: number;
  fmt?: CurveLabelFmt;
  digits?: number;
  position?: CurveLabelPosition;
  /** Distance from the point, points (0 to 40; 3 when absent). */
  offset?: number;
  /** Text size, points (4 to 72; the export's small label size when absent). */
  size?: number;
  font?: string;
  /** `#rrggbb`; absent = the curve's colour. */
  color?: string;
  /** Degrees, counter-clockwise, -90 to 90. */
  angle?: number;
  avoid?: LabelAvoid;
}

/** The look fields of a record that differ from the plain label (the export's small label up and to the right, in the curve's colour). */
export interface LabelLook {
  position?: CurveLabelPosition;
  offset?: number;
  size?: number;
  font?: string;
  color?: string;
  angle?: number;
}

export interface LabelSlot {
  /** Offset of the anchor from the point, points: right and up are positive. */
  dx: number;
  dy: number;
  ha: "left" | "center" | "right";
  va: "top" | "middle" | "bottom" | "baseline";
}
