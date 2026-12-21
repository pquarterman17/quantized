// Reflectivity fit — which spin state a measured column IS, from the file's own
// words (the column label, then the dataset's declared polarization), so a fit
// never silently takes a spin-flip curve, or a ++ curve, for an unpolarised one.
//
// The fit model is collinear: R++ and R-- only. A spin-flip curve (R+-, R-+,
// refl1d's .datB/.datC) has no model here, and a refused fit is the right answer
// (S21 sweep: a .datB opened as an "unpolarised" channel and fitted without a word).
// Pure; imported only by reflFitData.ts so it stays in that chunk.

export type DeclaredSpin = "+" | "-" | "flip" | null;

/** `R++`, `Rpp`, `R po` → "+"; `R--`, `Rmm`, `R mo` → "-"; `R+-`, `R-+`, `Rpm`,
 *  `Rmp` → "flip". A plain label says nothing (null). */
function fromLabel(label: string): DeclaredSpin {
  const l = label.trim().toLowerCase();
  if (/(\+\+|(^|[^a-z])r?(pp|po))$/.test(l)) return "+";
  if (/(--|(^|[^a-z])r?(mm|mo))$/.test(l)) return "-";
  if (/(\+-|-\+|(^|[^a-z])r?(pm|mp))$/.test(l)) return "flip";
  return null;
}

/** What a dataset says about ONE polarization (a single string, not a list of
 *  cross sections, which the column label settles): "++", "--", "spin flip",
 *  or ORSO's two-letter codes. */
function fromDataset(metadata: Record<string, unknown> | undefined): DeclaredSpin {
  const pol = metadata?.polarization;
  if (typeof pol !== "string") return null;
  const p = pol.trim().toLowerCase();
  if (p === "++" || p === "pp" || p === "po") return "+";
  if (p === "--" || p === "mm" || p === "mo") return "-";
  if (p === "+-" || p === "-+" || p === "pm" || p === "mp" || p.includes("spin flip")) return "flip";
  return null;
}

/** The spin a column is declared to have: its own label wins, then the dataset's
 *  single declared polarization; null when the file does not say. */
export function declaredSpin(metadata: Record<string, unknown> | undefined, label: string): DeclaredSpin {
  return fromLabel(label) ?? fromDataset(metadata);
}

/** A plain refusal when the bound spin cannot be right for this column, else null. */
export function spinRefusal(
  metadata: Record<string, unknown> | undefined,
  label: string,
  spin: "none" | "+" | "-",
  what: string,
): string | null {
  const d = declaredSpin(metadata, label);
  if (d === "flip") {
    return `${what}: this is a spin-flip curve. Only the ++ and -- curves can be fitted here, so it cannot be fitted.`;
  }
  if (d !== null && spin !== d) {
    const was = spin === "none" ? "unpolarised" : `spin ${spin}`;
    return `${what}: the file says this curve is spin ${d}, but the channel is set to ${was}. Set the channel to spin ${d}.`;
  }
  return null;
}

/** The measured spin-flip curves of a dataset (R+-, R-+, counts +-, or the single `R`
 *  column of a refl1d .datB/.datC), by column label. They are never fitted, so the fit
 *  panel names them rather than leaving them out without a word. */
export function spinFlipCurves(metadata: Record<string, unknown> | undefined, labels: readonly string[]): string[] {
  return labels.filter((l) => /^(R($|[\s+-])|counts)/.test(l.trim()) && declaredSpin(metadata, l) === "flip");
}
