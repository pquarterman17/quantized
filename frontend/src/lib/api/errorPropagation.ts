// Backend client for POST /api/errors/propagate (routes/error_propagation.py).
// Lazy: import it from lazy workshop code only.

import { postJSON } from "./http";

export interface PropagateRequest {
  expression: string;
  quantities: { name: string; value: number; error: number }[];
  method: "linear" | "montecarlo";
}

export interface PropagateResponse {
  value: number;
  error: number;
  rel_error: number;
  /** Monte Carlo only: the 95 % interval. */
  ci: [number, number] | null;
  partials: (number | null)[];
  contributions: (number | null)[];
}

export const propagateError = (body: PropagateRequest): Promise<PropagateResponse> =>
  postJSON("/api/errors/propagate", body);
