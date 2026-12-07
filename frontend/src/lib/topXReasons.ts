// The words for why curves cannot use the top X axis (lib/topXCurves.ts decides). Lazy: only the popups and the tests read it.

import { topXBlock, type TopXBlock, type TopXView } from "./topXCurves";

const WORDS: Record<TopXBlock, string> = {
  range: "A top X axis for curves needs the bottom X axis' From and To typed: a top range typed over an autoscaled axis is placed at draw time.",
  y2: "A top X axis for curves needs one Y axis: a second Y axis cannot take a per-curve X.",
  off: "Set the top axis to Linear with 'Curves can use it' on (Axis > X > Top axis).",
  zero: "The top axis needs a factor other than 0.",
  log: "A top X axis for curves needs a linear bottom X axis, or a log one with Shift 0 and a factor above 0.",
  break: "A top X axis for curves cannot be used with an X break.",
  date: "A top X axis for curves cannot be used on a date or time X axis.",
  exchange: "A top X axis for curves cannot be used while X and Y are exchanged.",
  waterfall: "The waterfall is in charge of the X positions.",
  type: "This plot type draws no second X axis.",
  group: "A grouped or faceted plot draws its own curves: use the plain overlay.",
};

/** Why curves cannot be drawn against a top X axis in this view, or null. */
export const topXRefusal = (v: TopXView): string | null => {
  const b = topXBlock(v);
  return b && WORDS[b];
};

/** Why one curve cannot take the choice, or null (a second-Y curve has its own axes). */
export const topXCurveRefusal = (v: TopXView, channel: number): string | null =>
  topXRefusal(v) ?? (v.y2Keys?.includes(channel) ? "A curve on the second Y axis cannot use the top X axis." : null);

/** The note a plot shows when flagged curves are left out (lib/topXCurves.ts `topXLeftOut`). */
export const topXLeftOutNote = (n: number, why: string | null): string =>
  `${n} curve${n === 1 ? " is" : "s are"} set to the top X axis and not drawn: ${why ?? "this drawing cannot place them there"}`;
