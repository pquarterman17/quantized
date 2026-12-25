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

export interface RelaxationModel {
  tau0: number | null;
  tau0_se: number | null;
  Ea_eV: number | null;
  Ea_eV_se: number | null;
  T0?: number | null;
  T0_se?: number | null;
  R2: number | null;
  AIC: number | null;
  BIC: number | null;
  tau_fit: (number | null)[];
}

export interface RelaxationResponse {
  arrhenius: RelaxationModel;
  vft: RelaxationModel;
  preferred: "Arrhenius" | "VFT";
  deltaAIC: number | null;
  deltaBIC: number | null;
}

export const compareRelaxation = (temperature: number[], relaxation_time: number[]): Promise<RelaxationResponse> =>
  postJSON("/api/relaxation/compare", { temperature, relaxation_time });
