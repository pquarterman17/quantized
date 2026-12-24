// Backend client for the MCMC posterior job (routes/fitting_posterior.py).
// Lazy: import it from lazy code only.

import { postJSON } from "./http";
import type { components } from "./schema";

export type PosteriorRequest = components["schemas"]["PosteriorRequest"];

export interface PosteriorResponse {
  paramNames: string[];
  params: number[];
  free: boolean[];
  posterior_median: (number | null)[];
  ci68Low: (number | null)[];
  ci68High: (number | null)[];
  ci95Low: (number | null)[];
  ci95High: (number | null)[];
  accept_rate: number;
  noise_sigma: number;
  /** Thinned draws, one row per draw, every parameter a column. */
  samples: number[][];
  /** The free parameters', in order. */
  correlation: (number | null)[][];
  diagnostic: { ess: (number | null)[]; r_hat: (number | null)[]; n_steps: number };
  warnings: string[];
}

export const submitPosterior = (body: PosteriorRequest): Promise<{ job_id: string }> =>
  postJSON("/api/fitting/posterior/job", body);
