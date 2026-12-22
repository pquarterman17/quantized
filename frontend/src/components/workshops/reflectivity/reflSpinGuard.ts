// Reflectivity fit — which spin state a measured column IS, from the file's own
// words (the column label, then the dataset's declared polarization), so a fit
// never silently takes a spin-flip curve, or a ++ curve, for an unpolarised one.
//
// All four cross sections can be fitted (the spin matrix engine). A spin-flip
// curve whose order the file does not state (refl1d's .datB/.datC, `Rpm`/`Rmp`:
// the two sources name the flip in opposite order) is never bound for the user:
// the channel must say "+-" or "-+" itself, and a flip curve taken for an
// unpolarised one is refused (S21 sweep: a .datB was fitted without a word).
// Pure; imported only by reflFitData.ts so it stays in that chunk.

/** "flip" = a spin-flip curve of unstated order. */
export type DeclaredSpin = "+" | "-" | "+-" | "-+" | "flip" | null;
type Spin = "none" | "+" | "-" | "+-" | "-+";

/** `R++`, `Rpp`, `R po` → "+"; `R--`, `Rmm`, `R mo` → "-"; `R+-` → "+-"; `R-+` → "-+";
 *  `Rpm`, `Rmp` → "flip" (order not stated). A plain label says nothing (null). */
function fromLabel(label: string): DeclaredSpin {
  const l = label.trim().toLowerCase();
  if (/(\+\+|(^|[^a-z])r?(pp|po))$/.test(l)) return "+";
  if (/(--|(^|[^a-z])r?(mm|mo))$/.test(l)) return "-";
  if (/\+-$/.test(l)) return "+-";
  if (/-\+$/.test(l)) return "-+";
  if (/(^|[^a-z])r?(pm|mp)$/.test(l)) return "flip";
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
  if (p === "+-") return "+-";
  if (p === "-+") return "-+";
  if (p === "pm" || p === "mp" || p.includes("spin flip")) return "flip";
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
  spin: Spin,
  what: string,
): string | null {
  const d = declaredSpin(metadata, label);
  if (d === null) return null;
  const isFlip = spin === "+-" || spin === "-+";
  if (d === "flip" ? isFlip : spin === d) return null;
  const was = spin === "none" ? "unpolarised" : `spin ${spin}`;
  if (d === "flip") {
    return `${what}: this is a spin-flip curve, but the channel is set to ${was}. Set the channel to spin +- or -+ (the file does not say which).`;
  }
  return `${what}: the file says this curve is spin ${d}, but the channel is set to ${was}. Set the channel to spin ${d}.`;
}

/** The measured spin-flip curves of a dataset (R+-, R-+, counts +-, or the single `R`
 *  column of a refl1d .datB/.datC), by column label. Their order is not always stated,
 *  so the fit panel names them rather than binding them for the user. */
export function spinFlipCurves(metadata: Record<string, unknown> | undefined, labels: readonly string[]): string[] {
  return labels.filter((l) => /^(R($|[\s+-]|pm|mp)|counts)/.test(l.trim()) && declaredSpin(metadata, l) === "flip");
}
