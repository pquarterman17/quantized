// "Fit each": one bounded single-peak fit per detected peak, each inside its own
// window (lib/peakFitReview.fitWindows), and a quality review of the outcome.
// Split out of usePeaks. A rejected fit is KEPT as a skipped peak with its
// reason, never dropped.

import { directionField, type PeakDirection } from "../../../lib/peakDirection";
import { fitPeak } from "../../../lib/api/peaks";
import type { KaLines } from "../../../lib/xrdWavelength";
import { postBySource, type FitSource, type Rows } from "../../../lib/fitSource";
import {
  fitWindows, reviewFit, skipReason,
  type FitMeta, type PeakReview, type PeakSeed, type SkippedPeak,
} from "../../../lib/peakFitReview";
import type { FittedPeak, Peak, SinglePeakFit } from "../../../lib/types";

type EachFit = SinglePeakFit & { converged?: boolean; center_at_bound?: boolean };

export interface FitEachRun {
  fitted: FittedPeak[];
  review: Omit<PeakReview, "fingerprint">;
  /** The Kα lines the fits were tied to (what the table records), or null for single-line fits. */
  ka: KaLines | null;
}

export async function runFitEach(args: {
  peaks: readonly Peak[];
  model: string;
  x: number[];
  y: number[];
  source: FitSource | undefined;
  fitRows: Rows;
  /** The source's Kα lines: each peak is then fitted as a tied Kα1 + Kα2 doublet. */
  ka?: KaLines | null;
  /** "down": the peaks are dips; each window is fitted as one. */
  direction?: PeakDirection;
  /** Called before each peak with its 0-based index; return false to stop. */
  next: (i: number) => boolean;
}): Promise<FitEachRun> {
  const { peaks, model, x, y, source, fitRows } = args;
  const windows = fitWindows(peaks);
  const fitted: FittedPeak[] = [];
  const seeds: PeakSeed[] = [];
  const meta: FitMeta[] = [];
  const skipped: SkippedPeak[] = [];
  for (let i = 0; i < peaks.length; i++) {
    if (!args.next(i)) break;
    const p = peaks[i];
    const body = {
      x, y, x_lo: windows[i][0], x_hi: windows[i][1],
      seed_center: p.center, seed_fwhm: p.fwhm, model, bounded: true, sloped: true, ...args.ka, ...directionField(args.direction ?? "up"),
    };
    const r = await postBySource<EachFit>("/api/peaks/fit", body, source, fitRows, () => fitPeak(body));
    if (r.success) {
      fitted.push({
        center: r.center, fwhm: r.fwhm, height: r.height, bg: r.bg,
        eta: r.eta, area: r.area, status: "fitted", model: r.model,
        ...(r.area_windowed ? { areaWindowed: true } : {}),
      });
      seeds.push({ center: p.center, fwhm: p.fwhm });
      meta.push({ atBound: r.center_at_bound === true, converged: r.converged, areaWindowed: r.area_windowed === true });
    } else {
      skipped.push({ index: i, center: p.center, reason: skipReason(r.reason) });
    }
  }
  return { fitted, review: reviewFit(seeds, fitted, { meta, skipped, ka: args.ka }), ka: args.ka ?? null };
}
