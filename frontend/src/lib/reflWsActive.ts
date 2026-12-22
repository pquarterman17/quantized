// Reflectometry workspace: the part of the model a run, a preview or a record describes. A cross section that is off is not in
// it. The model on screen keeps the switched-off curve (nothing is lost when it comes back); everything that fits, previews,
// exports or reports reads this view of it. Pure.

import type { WsData, WsModel } from "./reflWsModel";

/** The cross sections that are on. */
export const activeData = (data: readonly WsData[]): WsData[] => data.filter((d) => !d.off);

/** The model without its switched-off cross sections (the same object when none is off). */
export function activeModel(model: WsModel): WsModel {
  return model.data.some((d) => d.off) ? { ...model, data: activeData(model.data) } : model;
}

/** The samples that still have a cross section switched on. */
export function samplesInUse(model: WsModel): Set<string> {
  return new Set(activeData(model.data).map((d) => d.sample));
}
