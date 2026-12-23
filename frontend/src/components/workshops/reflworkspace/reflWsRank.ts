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

/** The fit as the saved record ran it: its own parameters (limits, ties, which are free) STARTING at the values it found, its own
 *  graded layers and repeats, and each channel in its own stack (a second data set, a second domain). Nothing here reads the table:
 *  the table may have changed since (a layer removed, limits moved, another data set switched on). The values the fit STARTED from
 *  would send the ranking's refit off on its own road, and a refit that ends early is a different fit. */
export function toRankFit(r: ReflFitRecord, built: readonly { channel: object }[]): RankFit {
  const found = new Map((r.result.parameters as { name: string; value: number }[]).map((p) => [p.name, p.value]));
  const bindings = r.request.channels;
  return {
    name: label(r),
    parameters: r.request.parameters.map((p) => (found.has(p.name) && Number.isFinite(found.get(p.name)) ? { ...p, value: found.get(p.name) } : p)) as never,
    channels: built.map((b, i) => ({ ...b.channel, ...(bindings[i].sample && bindings[i].sample !== "S1" ? { stack: bindings[i].sample } : {}) })) as never,
    ...(r.request.graded?.length ? { graded: r.request.graded as never } : {}),
    ...(r.request.repeats?.length ? { repeats: r.request.repeats as never } : {}),
  };
}

/** The reduced objective the record saved (chi-squared, or the log form), or null when it saved none. */
export const savedReduced = (r: ReflFitRecord): number | null => {
  const v = r.request.weighting === "log" ? r.result.reduced_sum_sq_log : r.result.reduced_chi2;
  return typeof v === "number" && Number.isFinite(v) ? v : null;
};

/** The ranking's own refit finds the saved fit again: within 1e-3 of the number the record holds. */
export function reproduces(r: ReflFitRecord, reduced: number): boolean {
  const saved = savedReduced(r);
  return saved === null || Math.abs(reduced - saved) <= 1e-3 * Math.max(Math.abs(saved), 1e-12);
}

export const NOT_REPRODUCED = "Can't be compared: it does not reproduce its saved fit.";

export interface Ranked {
  result: RankResult;
  /** Saved fits left out of the ranking, with the reason (they get no verdict). */
  left: { name: string; why: string }[];
}

export async function rankRecords(records: readonly ReflFitRecord[], datasets: readonly Dataset[], resolve: (id: string) => Promise<Dataset | undefined>, thorough: boolean, signal?: AbortSignal, onProgress?: (f: number, m: string) => void): Promise<Ranked> {
  const fits: RankFit[] = [];
  for (const r of records) {
    const prepared = await prepareRunChannels(r.request.channels, datasets, resolve, r.request.settings, r.request.weighting, [], []);
    fits.push(toRankFit(r, prepared.built));
  }
  const weighting = records[0].request.weighting === "log" ? "log" : "dr";
  let result = await layerRank(fits, weighting, thorough, signal, onProgress);
  // A fit that does not come back as it was saved says nothing about its model: it is left out, and the rest is ranked without it.
  const bad = result.ranking.filter((x) => {
    const rec = records.find((q) => label(q) === x.name);
    return rec !== undefined && !reproduces(rec, x.reduced);
  });
  if (bad.length === 0) return { result, left: [] };
  const names = new Set(bad.map((x) => x.name));
  const rest = fits.filter((f) => !names.has(f.name));
  if (rest.length >= 2) result = await layerRank(rest, weighting, thorough, signal, onProgress);
  else result = { ...result, ranking: [] };
  return { result, left: bad.map((x) => ({ name: x.name, why: NOT_REPRODUCED })) };
}
