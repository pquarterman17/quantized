// Short uncertainty spellings the label classifier leaves alone: `sy` / `dy` / `σy` (Y) and `sx` / `dx` / `σx` (X).
// Bare `dx` / `dy` is as likely a displacement as an uncertainty, `sy` a name of its own, so none is read on the
// name alone: the column must IMMEDIATELY FOLLOW a plain value column (a Y column) that is not itself an error or
// one of these. A file with nothing before it (`x, dy`: the channels here exclude X) keeps it as data, and so does a
// displacement table (two or more of dx / dy / dz: a vector's components, never uncertainties). FAIL CLOSED.
// Mirrored by src/quantized/io/error_axis_uncertainty.py: keep the two in step (parity corpus: tests/fixtures/error_labels).
import { flatNorm } from "./errorLabelCandidates";

const AXIS: Readonly<Record<string, "x" | "y">> = { sx: "x", dx: "x", "σx": "x", sy: "y", dy: "y", "σy": "y" };

export interface AxisUncertainty {
  channel: number;
  target: number;
  axis: "x" | "y";
}

/** Bindings for the short-spelled uncertainty columns of `labels`; `isError[i]` = the classifier already reads column i as one. */
export function axisUncertaintyBindings(labels: readonly string[], isError: readonly boolean[]): AxisUncertainty[] {
  const out: AxisUncertainty[] = [];
  const displacement = labels.filter((l) => /^d[xyz]$/.test(flatNorm(l))).length >= 2;
  const axisOf = (i: number) => AXIS[flatNorm(labels[i])];
  for (let ch = 1; ch < labels.length; ch++) {
    const axis = isError[ch] ? undefined : axisOf(ch);
    if (!axis || isError[ch - 1] || axisOf(ch - 1)) continue;
    if (displacement && /^d/.test(flatNorm(labels[ch]))) continue;
    out.push({ channel: ch, target: axis === "x" ? -1 : ch - 1, axis });
  }
  return out;
}
