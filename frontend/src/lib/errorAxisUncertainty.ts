// Short sigma spellings the label classifier leaves alone: `sy` / `σy` (Y) and `sx` / `σx` (X); `sigma_y` is the
// classifier's own. A bare `dx` / `dy` is NOT here: it is often a derivative or difference column (dM/dH), so it stays
// data unless the delta flag asks. A sigma name is still not read on the name alone: the column must IMMEDIATELY FOLLOW
// a plain value column (a Y column) that is not itself an error or one of these. A file with nothing before it
// (`x, sy`: the channels here exclude X) keeps it as data. FAIL CLOSED.
// Mirrored by src/quantized/io/error_axis_uncertainty.py: keep the two in step.
import { flatNorm } from "./errorLabelCandidates";

const AXIS: Readonly<Record<string, "x" | "y">> = { sx: "x", "σx": "x", sy: "y", "σy": "y" };

export interface AxisUncertainty {
  channel: number;
  target: number;
  axis: "x" | "y";
}

/** Bindings for the short-spelled sigma columns of `labels`; `isError[i]` = the classifier already reads column i as one. */
export function axisUncertaintyBindings(labels: readonly string[], isError: readonly boolean[]): AxisUncertainty[] {
  const out: AxisUncertainty[] = [];
  const axisOf = (i: number) => AXIS[flatNorm(labels[i])];
  for (let ch = 1; ch < labels.length; ch++) {
    const axis = isError[ch] ? undefined : axisOf(ch);
    if (!axis || isError[ch - 1] || axisOf(ch - 1)) continue;
    out.push({ channel: ch, target: axis === "x" ? -1 : ch - 1, axis });
  }
  return out;
}
