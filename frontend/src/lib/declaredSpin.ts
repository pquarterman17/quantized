// Which spin state a measured column is DECLARED to be, from the file's own words: the column label first, then the dataset's single
// declared polarization. Shared by the reflectivity fit (a fit never takes a spin-flip curve, or a ++ curve, for an unpolarised one) and by
// the waterfall (cross sections of one measurement are never offset from each other, lib/measurementSlots.ts). Pure.

/** "flip" = a spin-flip curve of unstated order. */
export type DeclaredSpin = "+" | "-" | "+-" | "-+" | "flip" | null;

/** `R++`, `Rpp`, `R po` → "+"; `R--`, `Rmm`, `R mo` → "-"; `R+-` → "+-"; `R-+` → "-+";
 *  `Rpm`, `Rmp` → "flip" (order not stated). A plain label says nothing (null). */
export function fromLabel(label: string): DeclaredSpin {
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
