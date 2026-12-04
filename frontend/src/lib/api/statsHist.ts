// The Stat histogram's two requests WITH the opt-in `fixed` / `height` / `cumulative` fields (`lib/statHistOpts.histWire`),
// kept out of `stats.ts` (eager) so a stage that never sets one pays nothing for them. A request with none is the plain
// `statsHistogram` / `statsHistogramMulti` call.

import type { CalcResult } from "../types";
import { postJSON } from "./http";

type Fields = object;

/** One column's histogram under the options (and an optional fit): `histogram_options` on the server. */
export function statsHistogramOpts(data: number[], bins: string | number, fit: string | null | undefined, fields: Fields): Promise<CalcResult> {
  return postJSON("/api/statplots/histogram", { data, bins, ...(fit ? { fit } : {}), ...fields });
}

/** Several columns on shared edges under the options. */
export function statsHistogramMultiOpts(columns: number[][], bins: string | number, fields: Fields): Promise<CalcResult> {
  return postJSON("/api/statplots/histogram-multi", { columns, bins, ...fields });
}
