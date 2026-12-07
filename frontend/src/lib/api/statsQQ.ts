// The Q-Q route's client (`/api/statplots/qq`), split out of `stats.ts` (its 500-line ceiling).

import { qqRequestFields, type QQOpts } from "../statQQOpts";
import { postJSON } from "./http";

export interface QQResponse {
  theoretical_quantiles: number[];
  sample_quantiles: number[];
  slope: number;
  intercept: number;
  /** `null` with `r_squared_reason` ("no spread") for a constant sample: no R², never NaN. */
  r_squared: number | null;
  r_squared_reason?: string;
  dist: string;
  n: number;
  /** Present only when the request asked for a non-default reference line / a band (`calc/statplots_qq.py`). */
  line?: string;
  band?: { method: string; level: number; lower: number[]; upper: number[]; axis?: string };
  /** The log-normal plot of a log value axis: `slope` and `intercept` are of ln(value). */
  log?: boolean;
}

/** Quantile-quantile / probability-plot coordinates against a distribution; `opts` adds the opt-in
 *  reference line and confidence band (`lib/statQQOpts`). */
export function statsQQ(data: number[], dist = "norm", opts?: QQOpts, log = false): Promise<QQResponse> {
  return postJSON("/api/statplots/qq", { data, dist, ...qqRequestFields(opts), ...(log ? { log } : {}) });
}
