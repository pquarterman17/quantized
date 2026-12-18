// A column that reads as the uncertainty of the X axis ("dq" beside a "q" axis,
// "q_err", "Temperature sigma"), proposed -- never bound -- by the import toast's
// "Bind as X error" action. The classifier (lib/errorRoles.ts) deliberately does
// not bind these on its own: a bare `dq` is as likely a displacement, and its X
// axis is not a channel it can name. This is the narrow, evidence-gated read the
// toast offers the user: the name is the X column's name plus an error token, and
// the units agree (a blank unit is neutral).

import { flatNorm } from "./errorLabelCandidates";
import { classifyErrorLabel } from "./errorLabelClassify";
import type { Dataset } from "./types";

const PREFIX = ["d", "delta", "err", "error", "sigma", "unc"];
const SUFFIX = ["err", "error", "sigma", "unc", "std", "sd", "se"];

/** The first of `cols` that reads as the X axis's error, or null. */
export function xErrorCandidate(ds: Dataset, cols: readonly number[]): number | null {
  const md = ds.data.metadata ?? {};
  const name = String(md.x_column_name ?? md.x_column_long ?? "").trim();
  const xflat = name ? flatNorm(name) : "";
  if (xflat === "") return null;
  const xUnit = String(md.x_column_unit ?? "").trim();
  for (const c of cols) {
    const label = ds.data.labels[c];
    if (!label) continue;
    const flat = flatNorm(label);
    const named =
      PREFIX.some((p) => flat === p + xflat) ||
      SUFFIX.some((s) => flat === xflat + s) ||
      classifyErrorLabel(label)?.base === xflat;
    const unit = (ds.data.units[c] ?? "").trim();
    if (named && (unit === "" || xUnit === "" || unit === xUnit)) return c;
  }
  return null;
}
