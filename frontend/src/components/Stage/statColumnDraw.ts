// The Stat Stage's draws for PICKED COLUMNS rather than a group list: Pareto, paired, marginal, and the one-sample modes
// (Q-Q, histogram, CDF). One dispatch, so `useStatStage.ts` (its 500-line ceiling) makes one call for all of them.

import { computeMarginalDraw, type MarginalPicks } from "./statDist2Draw";
import { computePairedDraw } from "./statDist3Draw";
import { computeParetoDraw, type ParetoOpts } from "./statParetoDraw";
import type { StatDrawData } from "./statRender";
import { computeSampleDraw, type SampleOpts } from "./statSampleDraw";
import type { DataStruct } from "../../lib/types";

export interface ColumnDrawOpts {
  pareto: ParetoOpts;
  paired: Parameters<typeof computePairedDraw>[1];
  marginal: MarginalPicks;
  sample: SampleOpts;
}

/** The draw for a mode that reads its own picked columns; rejects with the reason it cannot draw. */
export async function computeColumnDraw(
  mode: "pareto" | "paired" | "marginal" | "qq" | "histogram" | "cdf", data: DataStruct, o: ColumnDrawOpts,
): Promise<StatDrawData> {
  if (mode === "pareto") return computeParetoDraw(data, o.pareto);
  if (mode === "paired") return computePairedDraw(data, o.paired);
  if (mode === "marginal") return computeMarginalDraw(data, o.marginal);
  return computeSampleDraw(mode, data, o.sample);
}
