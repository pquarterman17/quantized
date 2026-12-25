// The one reading of an inverse-length (momentum transfer) unit: "1/Å" or
// "1/nm" in their spellings (nm^-1, nm⁻¹, 1/nanometre, ...). Matches what the
// combine backend accepts (calc/combine_pts.py `_per_angstrom`).

const forms = (names: string): RegExp => new RegExp(`^((1/|rad/|inv|inverse)(${names})|(${names})-1)$`);
const PER_ANGSTROM = forms("å|a|aa|angs?|angstroms?|[åa]ngstr[öo]m");
const PER_NM = forms("nm|nanometers?|nanometres?");

/** Which inverse length `unit` states, or null when it is not one (a bare "nm" or "Å" is a length). */
export function inverseLength(unit: string): "angstrom" | "nm" | null {
  if (/n[\s·⋅.*_]+m/i.test(unit)) return null; // "N m^-1" is newton per metre
  // NFKC folds the angstrom sign and superscripts; spaces, brackets and ^ are only spelling.
  const u = unit.normalize("NFKC").toLowerCase().replace(/\u2212/g, "-").replace(/[\s{}()[\]^*_]/g, "").replace(/\.$/, "");
  return PER_NM.test(u) ? "nm" : PER_ANGSTROM.test(u) ? "angstrom" : null;
}
