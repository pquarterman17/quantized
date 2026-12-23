// "Compare" saved fits: which of them can be put in one ranking, and the request that ranks them. The server refuses fits of other
// data, Q range or weighting; the same test is made here first (the digests of the points actually sent), so the list can grey
// them out with the reason before anything is asked.

import { layerRank, type RankFit, type RankResult } from "../../../lib/api/reflectivityLayercheck";
import type { Dataset } from "../../../lib/types";
import { prepareRunChannels } from "../reflectivity/reflFitRunPrep";
import { compile } from "./reflWsCompile";
import { setNamesOf, wantsWavelength, wsFitBody, type WsRequestTemplate } from "./reflWsBody";
import type { ReflFitChannel } from "../../../lib/api/reflectivity";
import { requestTemplate } from "./reflWsTemplate";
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

/** The values a saved fit found, put over a request's parameters (limits, ties and which are free stay as they are). */
function withFound<P extends { name: string; value: number }>(r: ReflFitRecord, parameters: readonly P[]): P[] {
  const found = new Map((r.result.parameters as { name: string; value: number }[]).map((p) => [p.name, p.value]));
  return parameters.map((p) => (Number.isFinite(found.get(p.name)) ? { ...p, value: found.get(p.name) as number } : p));
}

export const OLD_RECORD = "Can't be compared: it is an older saved fit without its model, and it names values of other data sets.";
const OWN_NAMES = /^(S[2-8]|B)\./;

/** The fit as the saved record ran it, asked the way a fit is asked: the record's own workspace model goes through the compile step
 *  and the template a run uses (each channel in its own stack, with its data set's own scale, background, angle offset, broadening
 *  and wavelength, the second stack, graded layers and repeats), laid over the points rebuilt from its own bindings and settings,
 *  then the values it FOUND put in. Nothing reads the table, which may have changed since. A record from before saved models can only
 *  be ranked when it names no value of another data set. Returns the reason instead when it cannot be asked. */
export async function rankFitOf(r: ReflFitRecord, datasets: readonly Dataset[], resolve: (id: string) => Promise<Dataset | undefined>): Promise<RankFit | string> {
  return rebuildFit(r, datasets, resolve);
}

/** A saved fit's request, rebuilt from the record alone, the way ranking and DREAM both need it (one path, `rankFitOf` and DREAM take it
 *  from here): returns the reason instead when the record cannot be asked, or when the data it was fitted to have changed since. */
export async function rebuildFit(r: ReflFitRecord, datasets: readonly Dataset[], resolve: (id: string) => Promise<Dataset | undefined>): Promise<RankFit | string> {
  const { settings, weighting } = r.request;
  const template = rankTemplate(r);
  if (typeof template === "string") return template;
  let prepared;
  try {
    prepared = await prepareRunChannels(r.request.channels, datasets, resolve, settings, weighting, template ? wantsWavelength(template) : [], template ? setNamesOf(template) : []);
  } catch (e) {
    return e instanceof Error ? e.message : String(e);
  }
  const changed = r.request.channels.findIndex((c, i) => c.digest && prepared.saved[i]?.digest !== c.digest);
  if (changed >= 0) return `The data of channel ${changed + 1} changed since this fit: run the fit again first.`;
  return template ? rankFitFrom(r, template, prepared.built) : toRankFit(r, prepared.built);
}

/** The request template the record was run with (null: an old record with nothing of other data sets), or why it cannot be asked. */
export function rankTemplate(r: ReflFitRecord): WsRequestTemplate | null | string {
  const ws = r.model.ws;
  if (!ws) return r.request.parameters.some((p) => OWN_NAMES.test(p.name)) ? OLD_RECORD : null;
  const compiled = compile(ws);
  if (compiled.channels.length !== r.request.channels.length) return "Can't be compared: its saved model and its saved channels do not match.";
  return requestTemplate(ws, compiled);
}

/** The template laid over the rebuilt points, as a run does it, with the found values put in. */
export function rankFitFrom(r: ReflFitRecord, template: WsRequestTemplate, built: readonly { channel: ReflFitChannel }[]): RankFit {
  const body = wsFitBody(template, built as never, r.request.weighting);
  return {
    name: label(r),
    parameters: withFound(r, body.parameters as unknown as { name: string; value: number }[]) as never,
    channels: body.channels as never,
    ...(body.graded?.length ? { graded: body.graded } : {}),
    ...(body.repeats?.length ? { repeats: body.repeats } : {}),
  };
}

/** The old way, for a record without a model: its own parameters at the found values, each channel in its own stack. */
export function toRankFit(r: ReflFitRecord, built: readonly { channel: object }[]): RankFit {
  const bindings = r.request.channels;
  return {
    name: label(r),
    parameters: withFound(r, r.request.parameters as unknown as { name: string; value: number }[]) as never,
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
  const left: { name: string; why: string }[] = [];
  for (const r of records) {
    const fit = await rankFitOf(r, datasets, resolve);
    if (typeof fit === "string") left.push({ name: label(r), why: fit });
    else fits.push(fit);
  }
  if (fits.length < 2) return { result: { kind: "quick", ranking: [], warnings: [], seconds: 0 }, left };
  const weighting = records[0].request.weighting === "log" ? "log" : "dr";
  let result = await layerRank(fits, weighting, thorough, signal, onProgress);
  // A fit that does not come back as it was saved says nothing about its model: it is left out, and the rest is ranked without it.
  const bad = result.ranking.filter((x) => {
    const rec = records.find((q) => label(q) === x.name);
    return rec !== undefined && !reproduces(rec, x.reduced);
  });
  if (bad.length === 0) return { result, left };
  const names = new Set(bad.map((x) => x.name));
  const rest = fits.filter((f) => !names.has(f.name));
  if (rest.length >= 2) result = await layerRank(rest, weighting, thorough, signal, onProgress);
  else result = { ...result, ranking: [] };
  return { result, left: [...left, ...bad.map((x) => ({ name: x.name, why: NOT_REPRODUCED }))] };
}
