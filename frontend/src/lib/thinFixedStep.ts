// A decoded Origin tick increment is independent of the panel's pixel size: on a page drawn small (a multi-panel
// page in a narrow window, shrunk by the letterbox) every step still gets a label and the labels overprint.
// uPlot's own `foundIncr` (the smallest increment its `space` rule allows at the axis' CURRENT pixel length) is
// the density bound: the effective step is the smallest whole multiple of the decoded one that is at least it, so
// ticks stay on the decoded grid and never crowd. Used by the spatial panel path only (`thinFixedSteps`): a lone
// plot keeps every decoded tick, as Origin draws it.

/** `step`, or the smallest integer multiple of it that is >= `foundIncr` (any non-finite input leaves `step`). */
export function thinnedStep(step: number, foundIncr: number | undefined): number {
  if (!(step > 0) || foundIncr === undefined || !Number.isFinite(foundIncr) || !(foundIncr > step)) return step;
  return step * Math.ceil(foundIncr / step - 1e-9);
}
