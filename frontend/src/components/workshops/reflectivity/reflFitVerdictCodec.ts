// Reflectivity fit record — reading the stored verdict and multi-start block
// back. Both are optional extras of a result: a malformed one costs the record
// that extra (the status then reads "not assessed"), never the record itself.

import type { ReflFitVerdict, ReflMultistart, ReflMultistartSolution } from "../../../lib/api/reflectivity";
import { Bad, isObj, list, need, num, numOrNull, oneOf, str } from "./reflFitCodec";

function verdict(v: unknown): ReflFitVerdict {
  if (!isObj(v)) throw new Bad("verdict");
  return {
    status: oneOf<ReflFitVerdict["status"]>(v.status, ["good", "poor", "unchecked"]),
    reduced_chi2: numOrNull(v.reduced_chi2) ?? null,
    dof: need(num(v.dof), "dof"),
    p_value: numOrNull(v.p_value) ?? null,
    limit: need(num(v.limit), "limit"),
    p_poor: need(num(v.p_poor), "p_poor"),
    advise_multistart: v.advise_multistart === true,
    message: str(v.message) ?? "",
    advice: str(v.advice) ?? null,
  };
}

function solution(v: unknown): ReflMultistartSolution {
  if (!isObj(v) || !isObj(v.parameters)) throw new Bad("solution");
  const parameters: Record<string, number> = {};
  for (const [k, x] of Object.entries(v.parameters)) parameters[k] = need(num(x), k);
  return {
    objective: need(num(v.objective), "objective"),
    reduced: need(num(v.reduced), "reduced"),
    delta_chi2: need(num(v.delta_chi2), "delta_chi2"),
    hits: need(num(v.hits), "hits"),
    equivalent: v.equivalent === true,
    parameters,
  };
}

function multistart(v: unknown): ReflMultistart {
  if (!isObj(v)) throw new Bad("multistart");
  return {
    starts: need(num(v.starts), "starts"),
    completed: need(num(v.completed), "completed"),
    seed: need(num(v.seed), "seed"),
    best_hits: need(num(v.best_hits), "best_hits"),
    equivalent_delta: need(num(v.equivalent_delta), "equivalent_delta"),
    ambiguous: v.ambiguous === true,
    solutions: list(v.solutions, solution),
  };
}

function lenient<T>(read: () => T): T | undefined {
  try {
    return read();
  } catch (e) {
    if (e instanceof Bad) return undefined;
    throw e;
  }
}

/** The optional `verdict` / `multistart` of a stored result, when readable. */
export function decodeJudgement(v: Record<string, unknown>): { verdict?: ReflFitVerdict; multistart?: ReflMultistart } {
  const vd = v.verdict === undefined ? undefined : lenient(() => verdict(v.verdict));
  const ms = v.multistart === undefined ? undefined : lenient(() => multistart(v.multistart));
  return { ...(vd ? { verdict: vd } : {}), ...(ms ? { multistart: ms } : {}) };
}
