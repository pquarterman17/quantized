// The simultaneous peak fit's model curve, evaluated in the browser from the fit's own result:
// the sum of the fitted peaks plus the polynomial background, exactly the composite
// `calc/peak_multifit.py::_composite_eval` minimises (the golden values in peakComposite.test.ts come
// from it). /api/peaks/fit-multi returns the parameters, not the curve, so the Peaks workshop draws it
// from the peak table it publishes. Pure lib.

const LN2 = Math.LN2;
const EPS = 2.220446049250313e-16;

export interface CompositePeak {
  center: number;
  fwhm: number;
  /** Height above the background (the fitted amplitude). */
  height: number;
  /** Pseudo-Voigt mixing; null/absent for every other shape. */
  eta?: number | null;
}

/** The shapes /api/peaks/fit-multi fits (`MULTI_MODELS`). */
export const COMPOSITE_MODELS = ["Lorentzian", "Gaussian", "Pseudo-Voigt", "Split Pearson VII", "TCH-pV"] as const;

export function isCompositeModel(model: string): boolean {
  return (COMPOSITE_MODELS as readonly string[]).includes(model);
}

export function profile(model: string, p: CompositePeak, x: number): number {
  const fw = p.fwhm !== 0 ? p.fwhm : EPS;
  const u = (x - p.center) / fw;
  const lor = p.height / (1 + 4 * u * u);
  const gau = p.height * Math.exp(-4 * LN2 * u * u);
  switch (model) {
    case "Gaussian": return gau;
    case "Pseudo-Voigt": {
      const eta = Math.max(0, Math.min(1, p.eta ?? 0));
      return eta * lor + (1 - eta) * gau;
    }
    case "Split Pearson VII": return p.height * (1 + 4 * (2 ** (1 / 1.5) - 1) * u * u) ** -1.5;
    case "TCH-pV": return 0.5 * lor + 0.5 * gau;
    default: return lor;
  }
}

/** A tied Kα1 + Kα2 doublet (`calc/peak_ka2.py::Ka2Spec`): wavelengths (Å) and the Kα2 / Kα1 intensity ratio. */
export interface Ka2 {
  l1: number;
  l2: number;
  ratio: number;
}

/** The doublet the backend fits for these Kα lines (`Ka2Spec.make`), or null when they are unusable (then it fits none). */
export function ka2Of(lines: { ka1_a: number; ka2_a: number; ka2_ratio?: number } | null | undefined): Ka2 | null {
  if (!lines) return null;
  const { ka1_a: a, ka2_a: b } = lines;
  if (!(Number.isFinite(a) && Number.isFinite(b) && a > 0 && a < b && b < 1.5 * a)) return null;
  const r = lines.ka2_ratio;
  return { l1: a, l2: b, ratio: r !== undefined && Number.isFinite(r) && r > 0 && r <= 1 ? r : 0.5 };
}

/** 2theta (deg) of the Kα2 copy of a Kα1 reflection at `c1` (`peak_ka2.ka2_center`); NaN where Bragg's law has none. */
export function ka2Center(c1: number, ka: Ka2): number {
  const s = Math.sin((0.5 * c1 * Math.PI) / 180) * (ka.l2 / ka.l1);
  return s > 0 && s < 1 ? (2 * Math.asin(s) * 180) / Math.PI : Number.NaN;
}

/** One fitted peak at `x`: its profile, plus its tied Kα2 copy when the fit was a doublet fit (`_composite_eval`). */
export function peakAt(model: string, p: CompositePeak, x: number, ka?: Ka2 | null): number {
  let y = profile(model, p, x);
  if (ka) {
    const c2 = ka2Center(p.center, ka);
    if (Number.isFinite(c2)) y += profile(model, { ...p, center: c2, height: ka.ratio * p.height }, x);
  }
  return y;
}

/** The joint fit's legend entry ("fit: Lorentzian, 2 peaks"), on the plot and in every export. */
export const peakFitName = (model: string, n: number): string => `fit: ${model}, ${n} peak${n === 1 ? "" : "s"}`;

/** A background polynomial, lowest order first: coefficients in raw x, or in `(x - xCenter) / xScale`. */
export type Background = readonly number[] | { coeffs: readonly number[]; xCenter: number; xScale: number };

/** The background of a fit result or saved provenance: the frame it was solved in when recorded,
 *  else (older records) the raw-x coefficients. */
export function bgOf(fit: { bgCoeffs: readonly number[]; xCenter?: number; xScale?: number; bgCoeffsScaled?: readonly number[] }): Background {
  const { bgCoeffsScaled: coeffs, xCenter, xScale } = fit;
  return coeffs && xCenter !== undefined && xScale ? { coeffs, xCenter, xScale } : fit.bgCoeffs;
}

/** The background polynomial at `x`. */
export function polyAt(bg: Background, x: number): number {
  const [c, t] = "coeffs" in bg ? [bg.coeffs, (x - bg.xCenter) / bg.xScale] : [bg, x];
  let y = 0;
  for (let i = c.length - 1; i >= 0; i--) y = y * t + c[i]!;
  return y;
}

/** The fit's model at each `x`: peaks + background; null where `x` is not finite, or outside `range`
 *  (the fitted x span: a polynomial background drawn past the data it was fitted on is no result). */
export function compositeCurve(
  model: string,
  peaks: readonly CompositePeak[],
  bg: Background,
  xs: readonly number[],
  range?: { lo: number; hi: number },
  ka?: Ka2 | null,
): (number | null)[] {
  return xs.map((x) => {
    if (!Number.isFinite(x) || (range && (x < range.lo || x > range.hi))) return null;
    let y = polyAt(bg, x);
    for (const p of peaks) y += peakAt(model, p, x, ka);
    return Number.isFinite(y) ? y : null;
  });
}
