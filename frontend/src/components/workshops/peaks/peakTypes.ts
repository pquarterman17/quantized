import type { RejectedPeak, XrdSourceInfo } from "../../../lib/api/peaks";
import type { PeakTable } from "../../../lib/peakTable";
import type { Dataset, MultiFitResult, Peak } from "../../../lib/types";
import type { PeakReview } from "../../../lib/peakFitReview";
import type { DirectionChoice } from "../../../lib/peakDirection";
import type { PeakFindParams } from "./peakFindParams";

export interface PeakFitOptions {
  model: string;
  bgDegree: number;
  linkMode: string;
  constrain: boolean;
}

export interface PeakFindRequest {
  params: PeakFindParams;
  seq: number;
}

export interface PeaksState {
  active: Dataset | null;
  peaks: Peak[];
  /** Candidates the XRD search removed (hump, Kα2 copies, satellites), each with its reason. */
  rejected: RejectedPeak[];
  /** Why the search listed nothing when the data say so (a centroided stick spectrum); null otherwise. */
  emptyNote: string | null;
  /** The source lines the XRD search used and whether the data carry a Kα2 (null: the plain /find ran). */
  xrdInfo: XrdSourceInfo | null;
  /** Which way the last search looked (dips for a transmittance column) and why; null before a search. */
  direction: DirectionChoice | null;
  busy: boolean;
  error: string | null;
  fitResult: MultiFitResult | null;
  /** Quality flags for the shown fit; null once it was edited or re-fit. */
  review?: PeakReview | null;
  peakTable: PeakTable | null;
  toggleExcluded: (peakId: string, excluded: boolean) => void;
  editFittedPeak: (peakId: string, patch: { center: number; fwhm: number; height: number; area: number }) => Promise<void>;
  removeFittedPeaks: (peakIds: ReadonlySet<string>) => Promise<void>;
  addDetectedPeakAt: (x: number) => void;
  removeDetectedPeaks: (indices: ReadonlySet<number>) => void;
  fitting: boolean;
  fitError: string | null;
  /** The shown fit was made under find settings that have since changed. */
  fitOutOfDate: boolean;
  fitTogether: (opts: PeakFitOptions) => Promise<void>;
  fitEach: (opts: PeakFitOptions) => Promise<void>;
  labelPeaks: (selectedIndices?: ReadonlySet<number>) => Promise<void>;
}
