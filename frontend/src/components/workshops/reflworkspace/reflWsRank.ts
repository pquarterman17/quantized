// "Compare" saved fits: which of them can be put in one ranking, and the request that ranks them. The server refuses fits of other
// data, Q range or weighting; the same test is made here first (the digests of the points actually sent), so the list can grey
// them out with the reason before anything is asked.

import { layerRank, type RankFit, type RankResult } from "../../../lib/api/reflectivityLayercheck";
import type { Dataset } from "../../../lib/types";
import { prepareRunChannels } from "../reflectivity/reflFitRunPrep";
import type { ReflFitRecord } from "../reflectivity/reflFitRecord";

export const OTHER_DATA = "A fit of other data, another Q range or another weighting cannot be compared with these.";

const dataKey = (r: ReflFitRecord): string => `${r.request.weighting}|${r.request.channels.map((c) => c.digest).sort().join(",")}`;

/** Why `r` cannot be ranked with the fits already ticked (the first of them says what the data are), or null. */
export function incomparable(r: ReflFitRecord, ticked: readonly ReflFitRecord[]): string | null {
  const first = ticked[0];
  return first && first.id !== r.id && dataKey(first) !== dataKey(r) ? OTHER_DATA : null;
}

const label = (r: ReflFitRecord): string => `#${r.seq}`;

/** The simplest supported first: fits not clearly worse than the best, by number of free values; then the worse ones. */
export function ordered(result: RankResult): RankResult["ranking"] {
  const ok = result.ranking.filter((x) => x.state !== "worse").sort((a, b) => a.n_free - b.n_free || b.statistic - a.statistic);
  const worse = result.ranking.filter((x) => x.state === "worse").sort((a, b) => b.statistic - a.statistic);
  return [...ok, ...worse];
}

export async function rankRecords(records: readonly ReflFitRecord[], datasets: readonly Dataset[], resolve: (id: string) => Promise<Dataset | undefined>, thorough: boolean, signal?: AbortSignal, onProgress?: (f: number, m: string) => void): Promise<RankResult> {
  const fits: RankFit[] = [];
  for (const r of records) {
    const bindings = r.request.channels;
    const prepared = await prepareRunChannels(bindings, datasets, resolve, r.request.settings, r.request.weighting, [], []);
    fits.push({
      name: label(r),
      parameters: r.request.parameters as never,
      channels: prepared.built.map((b, i) => ({ ...b.channel, ...(bindings[i].sample && bindings[i].sample !== "S1" ? { stack: bindings[i].sample } : {}) })) as never,
      ...(r.request.graded?.length ? { graded: r.request.graded as never } : {}),
      ...(r.request.repeats?.length ? { repeats: r.request.repeats as never } : {}),
    });
  }
  return layerRank(fits, records[0].request.weighting === "log" ? "log" : "dr", thorough, signal, onProgress);
}
