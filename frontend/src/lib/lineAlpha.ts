/** A line opacity worth storing: 0 up to (not including) 1 (1 is opaque = unset). The export's `line_alpha`
 *  (`calc/figure_line_alpha.py`) agrees. Kept out of `lineStyleSanitize.ts`, which is eager: only the lazy readers need it. */
export const validLineAlpha = (v: unknown): v is number => typeof v === "number" && Number.isFinite(v) && v >= 0 && v < 1;
