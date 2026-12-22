// Reflectometry workspace: how a model's repeat groups read in words (results, reports). Pure.

import type { WsModel } from "./reflWsModel";
import { orderedGroups } from "./reflWsRepeat";

/** The two summaries the results pane shows ("×20" and the sentence), or nothing when the model repeats nothing. */
export function repeatSummary(model: WsModel | null | undefined): { repeatsText?: string; repeatCounts?: string } {
  if (!model) return {};
  const text = describeRepeats(model);
  if (!text) return {};
  const counts = [...orderedGroups(model.layers, model.repeats), ...(model.mixture ? orderedGroups(model.mixture.layers, model.mixture.repeats) : [])].map((g) => `×${g.group.count}`);
  return { repeatsText: text, repeatCounts: counts.join(", ") };
}

/** A short phrase for results and reports: "Layers 1 to 2 repeated 20 times", or "" when there are none. */
export function describeRepeats(model: WsModel): string {
  const names = (layers: WsModel["layers"], groups: WsModel["repeats"]): string[] =>
    orderedGroups(layers, groups).map(({ group, span }) => {
      const list = layers.slice(span.first, span.last + 1).map((l) => l.name).join(", ");
      return `${list} repeated ${group.count} times`;
    });
  return [...names(model.layers, model.repeats), ...(model.mixture ? names(model.mixture.layers, model.mixture.repeats).map((s) => `second stack: ${s}`) : [])].join("; ");
}
