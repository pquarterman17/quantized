// The ink of the part of a bar's error whisker that lies ON the bar (`lib/barWhiskerInk`): null when the plot's ink reads on that bar's face.
import { barLookSpec } from "../../lib/barLook";
import { whiskerInsideInk } from "../../lib/barWhiskerInk";
import type { SeriesLook } from "../../lib/statSeriesLooks";
import { cssVar } from "./statRender";

const BAR_ALPHA = 0.75; // the stage's plain bar fill (`statBarPaint`)

/** `color` is the series colour the bar is drawn in, `look` its look: a bar with no fill has no face to lose the whisker on. */
export function whiskerOnBar(ink: string, color: string, look: SeriesLook | undefined): string | null {
  const spec = barLookSpec(look);
  if (spec?.fill === "none") return null;
  const face = spec?.fill && !spec.fill.startsWith("--") ? spec.fill : color;
  return whiskerInsideInk(ink, face, spec?.alpha ?? BAR_ALPHA, cssVar("--axes-bg", "#fff"));
}
