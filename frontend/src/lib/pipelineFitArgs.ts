// The start / bounds / hold arguments of an exported fit step's `qz.fit_model(...)` call. A start the user did not
// type (`autoStart`, lib/fitAutoStart.ts) is `None`, so the script guesses it from ITS data as the app's replay does.

/** `, p0=[...], lower=[...], ...` for whichever lists the step recorded; "" when it recorded no `p0` list. */
export function fitStartArgs(p: Record<string, unknown>, toPy: (value: unknown) => string): string {
  if (!Array.isArray(p.p0)) return "";
  const auto = Array.isArray(p.autoStart) ? p.autoStart : [];
  const p0 = p.p0.map((v, i) => (auto.includes(i) ? null : v));
  return ["p0", "lower", "upper", "fixed", "constraints"]
    .filter((k) => Array.isArray(p[k]))
    .map((k) => `, ${k}=${toPy(k === "p0" ? p0 : p[k])}`)
    .join("");
}
