// Reflectometry workspace: repeat groups at compile time. The model holds groups by layer id; here (and only here)
// they become the request's first/last row positions, in the order the backend numbers them (top of each stack first,
// the first stack's groups before the second stack's). `repeat{k}.top_roughness` (`B.repeat{k}...` for the second
// stack) is the optional roughness of a group's very top interface; k counts every group of that stack, with or
// without one.

import type { WsModel, WsParam } from "../../../lib/reflWsModel";
import { MAX_REPEAT_GROUPS, orderedGroups, repeatProblems } from "../../../lib/reflWsRepeat";

/** One repeat group of the request (`repeats` of the fit and DREAM bodies). */
export interface WireRepeat {
  first: number;
  last: number;
  count: number;
  stack?: "B";
}

export interface RepeatCompiled {
  repeats: WireRepeat[];
  /** The top-interface roughness parameters of the groups that use one, by wire name. */
  tops: { name: string; param: WsParam }[];
  problems: string[];
}

export function compileRepeats(model: WsModel): RepeatCompiled {
  const repeats: WireRepeat[] = [];
  const tops: RepeatCompiled["tops"] = [];
  const problems: string[] = [];
  const one = (layers: WsModel["layers"], groups: WsModel["repeats"], second: boolean): void => {
    problems.push(...repeatProblems(layers, groups, second ? "Second stack: " : ""));
    orderedGroups(layers, groups).forEach(({ group, span }, k) => {
      repeats.push({ first: span.first, last: span.last, count: group.count, ...(second ? { stack: "B" as const } : {}) });
      if (group.topRoughness) tops.push({ name: `${second ? "B." : ""}repeat${k + 1}.top_roughness`, param: group.topRoughness });
    });
  };
  one(model.layers, model.repeats, false);
  if (model.mixture) one(model.mixture.layers, model.mixture.repeats, true);
  if (repeats.length > MAX_REPEAT_GROUPS) problems.push(`A model can have at most ${MAX_REPEAT_GROUPS} repeat groups.`);
  return { repeats, tops, problems: [...new Set(problems)] };
}

/** The request's `repeats` of the PLAIN routes (simulate, SLD profile): first/last are rows of a stack whose graded
 *  layers were written out as `sizes[i]` rows each (all 1 when nothing is graded). Primary stack only. */
export function plainRepeats(model: WsModel, sizes?: readonly number[]): { first: number; last: number; count: number; top_roughness?: number }[] {
  const offset = [0];
  for (let i = 0; i < model.layers.length; i++) offset.push(offset[i] + (sizes?.[i] ?? 1));
  return orderedGroups(model.layers, model.repeats).map(({ group, span }) => ({
    first: offset[span.first],
    last: offset[span.last + 1] - 1,
    count: group.count,
    ...(group.topRoughness ? { top_roughness: group.topRoughness.value } : {}),
  }));
}

export { describeRepeats, repeatSummary } from "../../../lib/reflWsRepeatText";
