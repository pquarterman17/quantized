// Reflectometry workspace: repeat groups at compile time. The model holds groups by layer id; here (and only here)
// they become the request's first/last row positions, in the order the backend numbers them (top of each stack first,
// the first stack's groups before the second stack's). `repeat{k}.top_roughness` (`B.repeat{k}...` for the second
// stack) is the optional roughness of a group's very top interface; k counts every group of that stack, with or
// without one. `repeat{k}.thickness_drift` / `.roughness_drift` are the two numbers of a group whose drift is on.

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
  /** The drift parameters of the groups whose drift is on: `thickness` is a fraction, `roughness` is in Å; `room` is twice
   *  the group's smallest roughness, the largest roughness drift that leaves no period below zero. */
  drifts: { name: string; kind: "thickness" | "roughness"; param: WsParam; room: number }[];
  problems: string[];
}

export function compileRepeats(model: WsModel): RepeatCompiled {
  const repeats: WireRepeat[] = [];
  const tops: RepeatCompiled["tops"] = [];
  const drifts: RepeatCompiled["drifts"] = [];
  const problems: string[] = [];
  const one = (layers: WsModel["layers"], groups: WsModel["repeats"], second: boolean): void => {
    problems.push(...repeatProblems(layers, groups, second ? "Second stack: " : ""));
    orderedGroups(layers, groups).forEach(({ group, span }, k) => {
      repeats.push({ first: span.first, last: span.last, count: group.count, ...(second ? { stack: "B" as const } : {}) });
      const base = `${second ? "B." : ""}repeat${k + 1}`;
      if (group.topRoughness) tops.push({ name: `${base}.top_roughness`, param: group.topRoughness });
      if (group.drift?.on) {
        const room = 2 * Math.min(...layers.slice(span.first, span.last + 1).map((l) => l.roughness.value));
        drifts.push({ name: `${base}.thickness_drift`, kind: "thickness", param: group.drift.thickness, room });
        drifts.push({ name: `${base}.roughness_drift`, kind: "roughness", param: group.drift.roughness, room });
      }
    });
  };
  one(model.layers, model.repeats, false);
  if (model.mixture) one(model.mixture.layers, model.mixture.repeats, true);
  if (repeats.length > MAX_REPEAT_GROUPS) problems.push(`A model can have at most ${MAX_REPEAT_GROUPS} repeat groups.`);
  return { repeats, tops, drifts, problems: [...new Set(problems)] };
}

/** The request's `repeats` of the PLAIN routes (simulate, SLD profile): first/last are rows of a stack whose graded
 *  layers were written out as `sizes[i]` rows each (all 1 when nothing is graded). Primary stack only. */
export function plainRepeats(
  model: WsModel,
  sizes?: readonly number[],
): { first: number; last: number; count: number; top_roughness?: number; thickness_drift?: number; roughness_drift?: number }[] {
  const offset = [0];
  for (let i = 0; i < model.layers.length; i++) offset.push(offset[i] + (sizes?.[i] ?? 1));
  return orderedGroups(model.layers, model.repeats).map(({ group, span }) => ({
    first: offset[span.first],
    last: offset[span.last + 1] - 1,
    count: group.count,
    ...(group.topRoughness ? { top_roughness: group.topRoughness.value } : {}),
    ...(group.drift?.on ? { thickness_drift: group.drift.thickness.value, roughness_drift: group.drift.roughness.value } : {}),
  }));
}

export { describeRepeats, repeatSummary } from "../../../lib/reflWsRepeatText";
