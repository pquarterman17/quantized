// The ways a curve's points can be joined, as ONE list for the Line tab's "Connect" control, the
// sanitizers and the tests (plan item 55, Origin's Line > Connect). A curve stores the choice in two
// keys that already existed: `connect` (a spline, monotone or B-spline curve, or segments) and `step`
// (a stepped line); "none" is no line at all (width 0, as the Trace "Scatter" preset stores it) and
// "straight" is none of them. The choice is read from, and written back to, those keys so every older
// place (the Figure Builder's step mode, the plot-type gallery, a saved file) reads and writes the
// same value. The geometry of each kind is `lib/connectCurve.ts` (canvas) and `calc/figure_connect.py`
// (export); this module is only the vocabulary.

// FORWARD COMPATIBILITY of the new values ("monotone", "bspline", "segments2", "segments3"; the key itself is old):
// SAFE-DROP, classified by hand against `git show v0.46.0:frontend/src/lib/uplotSeries.ts` and `publicationStyles.ts`.
// v0.46.0 draws only `connect === "spline"` and treats any other value as no connect, so a file reopens with the same
// points joined by the plain straight line (its publication sanitizer passes `connect` as stored, and its backend ignores
// a kind it does not know). A plainer figure, never a wrong value; "segments2/3" reopen with every row joined, the one case
// that shows MORE line than the author drew. Not gated.

import type { ConnectKind, SeriesStyle, StepMode } from "./seriesStyleTypes";

/** Every value `SeriesStyle.connect` may hold. */
export const CONNECT_KINDS: readonly ConnectKind[] = ["spline", "monotone", "bspline", "segments2", "segments3"];

export type ConnectChoice = "none" | "straight" | ConnectKind | `step-${StepMode}`;

/** The control's options, in the order Origin lists them. */
export const CONNECT_CHOICES: readonly { value: ConnectChoice; label: string }[] = [
  { value: "none", label: "None" },
  { value: "straight", label: "Straight" },
  { value: "spline", label: "Spline" },
  { value: "monotone", label: "Monotone" },
  { value: "bspline", label: "B-spline" },
  { value: "step-pre", label: "Step before" },
  { value: "step-mid", label: "Step middle" },
  { value: "step-post", label: "Step after" },
  { value: "segments2", label: "2-point segments" },
  { value: "segments3", label: "3-point segments" },
];

/** The choice a style stands for: a connect wins over a step (the canvas and the export both draw it so), and
 *  no line at all (width 0) over the shape of a line that is not drawn. */
export function connectChoiceOf(style: Pick<SeriesStyle, "connect" | "step" | "width"> & Partial<SeriesStyle>): ConnectChoice {
  if (style.width === 0) return "none";
  if (style.connect && CONNECT_KINDS.includes(style.connect)) return style.connect;
  return style.step ? `step-${style.step}` : "straight";
}

/** The style keys that make `choice`. "None" is the Trace "Scatter" preset (width 0 with markers); leaving it
 *  restores the default width. */
export function connectPatch(choice: ConnectChoice, style: Pick<SeriesStyle, "width">): Partial<SeriesStyle> {
  if (choice === "none") return { connect: undefined, step: undefined, width: 0, marker: true };
  const widthBack = style.width === 0 ? { width: undefined } : {};
  if (choice === "straight") return { connect: undefined, step: undefined, ...widthBack };
  if (choice.startsWith("step-")) return { connect: undefined, step: choice.slice(5) as StepMode, ...widthBack };
  return { connect: choice as ConnectKind, step: undefined, ...widthBack };
}

/** Kinds that fit a curve through its rows, sampled `SUBSTEPS` times a segment: they are refused above
 *  `SPLINE_MAX_ROWS` points, and a spline or a monotone curve needs X strictly monotonic. */
export const FITTED_KINDS: readonly ConnectKind[] = ["spline", "monotone", "bspline"];
