// The wizard's model fit keeps every peak where "Fit each" and the joint fit keep it: its own window
// (lib/peakFitReview `fitWindows`: +-3 detected FWHM, cut at the midpoint to the nearest neighbouring peak).
// One rule, three users: the DEFAULT centre and width limits of the parameter table (`seedLimits`), the data
// the fit sees when found peaks are left out of it (`windowData`), and the review that names a peak the fit
// pushed out of it. Pure. The defaults only: a limit the user typed, or one saved in a recipe, is never changed.

import { WINDOW_HALF_FWHM, fitWindows } from "../../../lib/peakFitReview";

export interface PeakSpan { center: number; fwhm: number }

/** Default [centre min, centre max, width max] per peak: the centre inside its window, a width at most the
 *  window's full unclipped width (6 FWHM: a peak wider than that is not the peak that was found). */
export function seedLimits(peaks: readonly PeakSpan[]): { centre: [number, number]; widthMax: number }[] {
  const win = fitWindows(peaks);
  return peaks.map((p, i) => ({ centre: win[i], widthMax: 2 * WINDOW_HALF_FWHM * p.fwhm }));
}

/** Whether the fit sees only the fitted peaks' windows: when the trace is known to hold structure the model does not,
 *  i.e. found peaks were left out, or the XRD search made the list (it sets humps and satellites aside). Any other
 *  fit uses every point in range. */
export const fitsWindowsOnly = (leftOut: number, xrd: boolean): boolean => leftOut > 0 || xrd;

/** Indices of the points inside some fitted peak's window (the unclipped +-3 FWHM: the data a peak owns). */
export function windowIndices(x: readonly number[], fitted: readonly PeakSpan[]): number[] {
  const out: number[] = [];
  for (let i = 0; i < x.length; i++) {
    if (fitted.some((p) => Math.abs(x[i] - p.center) <= WINDOW_HALF_FWHM * p.fwhm)) out.push(i);
  }
  return out;
}

/** The fit's data: only the points inside the fitted peaks' windows. The model fit takes at most 9 peaks, and the
 *  flank of a found-but-unfitted neighbour left in the data pulls a fitted peak wide or sideways (La2NiO4: a 0.3-wide
 *  peak at 53.6 deg ended 85 deg wide, still "converged"). Measured on the six corpus scans this is also the fastest
 *  (YIG_Py_S3 7 s -> 0.35 s over five decades) and leaves the fewest peaks on a limit. With too few points inside the
 *  windows to fit, or no peaks, the data are untouched. */
export function windowData(
  x: number[], y: number[], yErr: number[] | null | undefined, fitted: readonly PeakSpan[],
): { x: number[]; y: number[]; yErr: number[] | null | undefined } {
  if (fitted.length === 0) return { x, y, yErr };
  const keep = windowIndices(x, fitted);
  if (keep.length < Math.max(20, 6 * fitted.length)) return { x, y, yErr };
  return { x: keep.map((i) => x[i]), y: keep.map((i) => y[i]), yErr: yErr ? keep.map((i) => yErr[i]) : yErr };
}
