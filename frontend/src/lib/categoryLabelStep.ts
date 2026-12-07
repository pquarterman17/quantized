// How many category tick labels fit, and which of them show: the thinning rule every categorical Stat axis shares.
//
// A rotated or wrapped label needs a minimum slot (a rotated line is one line-height thick, measured across the
// slot: line-height x sqrt 2 at 45 degrees, one line-height at 90). When the slot is narrower than that, the labels
// would overlap, so only every `step`-th label (the first, then each `step` after it) is drawn and the axis caption
// carries `labelStepHint` so a hidden label is never silent. A pitch that fits needs no step (step 1).
//
// Pure. Export twin: `calc/figure_label_step.py`; both are pinned by `tests/fixtures/wire/stat_label_step.json`
// (each side feeds the rule its OWN text widths and slot pitch, as `fitCategoryLabels` does).

/** The smallest step (in categories) at which labels turned by `rotation` clear each other in slots `pitch` wide.
 *  `widest` is the widest drawn line, used only upright (a wrapped label). Step 1 when nothing overlaps. */
export function categoryLabelStep(rotation: number, widest: number, pitch: number, lineHeight: number): number {
  if (!(pitch > 0)) return 1;
  const turn = Math.abs(rotation);
  // parallel lines of thickness `lineHeight` one pitch apart along the axis are pitch x sin(angle) apart
  const need = rotation === 0 ? widest : turn === 45 ? lineHeight * Math.SQRT2 : turn === 90 ? lineHeight : lineHeight / Math.sin((turn * Math.PI) / 180);
  return Math.max(1, Math.ceil(need / pitch - 1e-9));
}

/** The Pareto's tick labels: upright when the widest fits its slot, else 45 degrees (90 when the slot is narrower
 *  than 45-degree lines need), plus the step that keeps the rotated ones apart. */
export function categoryLabelPlan(widest: number, pitch: number, lineHeight: number): { rotation: number; step: number } {
  if (!(pitch > 0) || widest <= pitch) return { rotation: 0, step: 1 };
  const rotation = pitch >= lineHeight * Math.SQRT2 ? 45 : 90;
  return { rotation, step: categoryLabelStep(rotation, widest, pitch, lineHeight) };
}

/** The caption note for a thinned axis, or null when every label shows. */
export const labelStepHint = (step: number): string | null => (step > 1 ? `1 in ${step} labels shown` : null);

/** The axis caption with the hint appended (the hint alone when the caption is empty). */
export function withLabelHint(caption: string, step: number): string {
  const hint = labelStepHint(step);
  return hint ? (caption ? `${caption} · ${hint}` : hint) : caption;
}

/** Whether the label at `index` is drawn at this step. */
export const showsLabel = (index: number, step: number): boolean => index % Math.max(1, step) === 0;
