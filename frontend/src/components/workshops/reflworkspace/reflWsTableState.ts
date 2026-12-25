// Reflectometry workspace: does the table hold the numbers of the saved fit on
// show? A verdict belongs to the FITTED values, so the status chip must not
// claim it for anything else (after "Restore setup" the table holds the values
// the fit started from). Pure.

import { applyFitted } from "./reflWsModelOps";
import { fittedValues, type WsParamResult } from "./reflWsResults";
import type { ReflFitRecord } from "../reflectivity/reflFitRecord";
import type { WsModel } from "./reflWsTypes";

/** "start": the values the fit started from; "other": neither those nor its result. */
export type WsTableValues = "start" | "other";

/** Null when the table holds the fit's result (or there is no saved fit on show). */
export function tableValues(model: WsModel, saved: ReflFitRecord | null): WsTableValues | null {
  if (!saved) return null;
  // Another probe or another number of layers: whatever the names say, this is not the stack the fit ran on.
  if (model.radiation !== saved.model.radiation || model.layers.length !== saved.model.layers.length) return "other";
  // By value: applyFitted may return a new object that holds the same numbers.
  const now = JSON.stringify(model);
  const holds = (values: Record<string, number>): boolean => JSON.stringify(applyFitted(model, values)) === now;
  if (holds(fittedValues(saved.result.parameters as WsParamResult[]))) return null;
  return holds(Object.fromEntries(saved.request.parameters.map((p) => [p.name, p.value]))) ? "start" : "other";
}
