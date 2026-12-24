// Backend client for analyses over a measured series (routes/series_analysis.py).
// Lazy: import it from lazy workshop code only.

import { postJSON } from "./http";
import type { components } from "./schema";

export type TrackPeakRequest = components["schemas"]["TrackPeakRequest"];

export interface TrackPeakResponse {
  center: (number | null)[];
  centerErr: (number | null)[];
  height: (number | null)[];
  fwhm: (number | null)[];
  area: (number | null)[];
  R2: (number | null)[];
  found: boolean[];
  reason: string[];
  nDatasets: number;
}

export const trackPeak = (body: TrackPeakRequest, signal?: AbortSignal): Promise<TrackPeakResponse> =>
  postJSON("/api/peaks/track", body, signal);
