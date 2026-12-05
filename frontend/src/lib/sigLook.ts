// The look of the significance brackets, stars and letters over a statistics plot (plan item 53, S27/P78/S25): the font, its size and
// colour, the line width, the gap between a bracket and what it spans, and the length of its end tips. One record per plot type, saved
// as `statMarks.<mode>.sigLook` and validated where it is read (`cleanSigLook`), so a saved value that is wrong in type or range is dropped.
//
// The screen and the export read ONE resolved object (`SigLookWire`, pinned by `tests/fixtures/wire/sig_look.json`): the text and line
// parts ride on `ComparisonMarks.look`; the gap and the tips change WHERE the bracket stands, so the client's layout folds them in
// (`statCompareLayout`) and the export draws the laid-out numbers, as it always did. An unset record draws exactly as before.
//
// FORWARD COMPATIBILITY: the key sits inside `statMarks.<mode>`; v0.46.0 keeps only the keys it knows there and draws the default look
// (SAFE-DROP, `workspaceForwardCompatStat.ts`).

export interface SigLook {
  /** A font family name; unset = the plot's own. */
  family?: string;
  /** Points. */
  size?: number;
  bold?: boolean;
  /** Hex; unset = the plot's ink. */
  color?: string;
  /** Points (the bracket's lines). */
  lineWidth?: number;
  /** Percent of the value span between a bracket and the tallest thing it spans. */
  gap?: number;
  /** Percent of the value span: the length of a bracket's two end tips. */
  tip?: number;
}

export const SIG_GAP_DEFAULT = 3;
export const SIG_TIP_DEFAULT = 2;

/** The room a mark's text takes, as the layout reserves it for a size the user typed (both sides read this one layout). The export
 *  figure's value axis is about 190 pt tall and a window's far taller, so the share is taken of a deliberately small reference axis:
 *  the room is then enough in either, and a window only carries more air than it needs. An untouched look keeps the layout's own shares. */
export const SIG_REFERENCE_AXIS_PT = 150;
/** The axis the stacking of the labels (their level spacing and an "n=" caption) is reserved for: a single-column figure's plot is about
 *  100 pt tall and the brackets stacked above the data take a third of the value axis, so a label needs 75 pt of reference to keep its
 *  line height clear of the bracket above it there; a taller figure or window only carries more air. */
export const SIG_STACK_REFERENCE_AXIS_PT = 75;
/** The same for a size the user typed: the plot draws it at exactly that size (the default is a size smaller than its 9 pt), so the frame
 *  and the bracket above need a little more. */
export const SIG_TYPED_STACK_REFERENCE_AXIS_PT = 60;
/** Line height of the mark's text as a multiple of its size. */
export const SIG_LINE_EM = 1.5;

export interface SigLookWire {
  family: string | null;
  size: number | null;
  bold: boolean;
  /** null = the ink (screen) / black (export). */
  color: string | null;
  /** null = 1 pt. */
  line_width: number | null;
}

const HEX = /^#[0-9a-fA-F]{6}$/;
const inRange = (v: unknown, lo: number, hi: number): v is number => typeof v === "number" && Number.isFinite(v) && v >= lo && v <= hi;

/** The fields of a saved look that validate, or undefined when none does. */
export function cleanSigLook(raw: unknown): SigLook | undefined {
  if (typeof raw !== "object" || raw === null || Array.isArray(raw)) return undefined;
  const o = raw as Record<string, unknown>;
  const out: SigLook = {};
  if (typeof o.family === "string" && o.family.trim() && o.family.length <= 80) out.family = o.family.trim();
  if (inRange(o.size, 1, 200)) out.size = o.size;
  if (o.bold === true) out.bold = true;
  if (typeof o.color === "string" && HEX.test(o.color)) out.color = o.color.toLowerCase();
  if (inRange(o.lineWidth, 0.1, 10)) out.lineWidth = o.lineWidth;
  if (inRange(o.gap, 0, 20)) out.gap = o.gap;
  if (inRange(o.tip, 0, 10)) out.tip = o.tip;
  return Object.keys(out).length ? out : undefined;
}

/** The text and line part the painters and the export read; null when the look sets none of it. */
export function sigLookWire(look: SigLook | undefined): SigLookWire | null {
  if (!look || (look.family === undefined && look.size === undefined && !look.bold && look.color === undefined && look.lineWidth === undefined)) return null;
  return { family: look.family ?? null, size: look.size ?? null, bold: look.bold === true, color: look.color ?? null, line_width: look.lineWidth ?? null };
}
