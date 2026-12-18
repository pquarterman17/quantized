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

/** The joint fit's legend entry ("fit: Lorentzian, 2 peaks"), on the plot and in every export. */
export const peakFitName = (model: string, n: number): string => `fit: ${model}, ${n} peak${n === 1 ? "" : "s"}`;

/** The background polynomial (`bgCoeffs` = [c0, c1, ...], lowest order first) at `x`. */
export function polyAt(bgCoeffs: readonly number[], x: number): number {
  let y = 0;
  for (let i = bgCoeffs.length - 1; i >= 0; i--) y = y * x + bgCoeffs[i]!;
  return y;
}

/** The fit's model at each `x`: peaks + background; null where `x` is not finite, or outside `range`
 *  (the fitted x span: a polynomial background drawn past the data it was fitted on is no result). */
export function compositeCurve(
  model: string,
  peaks: readonly CompositePeak[],
  bgCoeffs: readonly number[],
  xs: readonly number[],
  range?: { lo: number; hi: number },
): (number | null)[] {
  return xs.map((x) => {
    if (!Number.isFinite(x) || (range && (x < range.lo || x > range.hi))) return null;
    let y = polyAt(bgCoeffs, x);
    for (const p of peaks) y += profile(model, p, x);
    return Number.isFinite(y) ? y : null;
  });
}
