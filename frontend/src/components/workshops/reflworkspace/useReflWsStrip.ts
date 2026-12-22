// Reflectometry workspace: the stack the strip draws. It is the stack of the model the profile on show came from: the model
// as it stands before any fit, the live fit's values written into a copy of it, or a saved fit's own model with its values.
// The copy is never stored; the model in the store is untouched.

import { useMemo } from "react";

import type { ReflFitResult } from "../../../lib/api/reflectivity";
import type { WsModel, SampleId } from "./reflWsTypes";
import type { ReflFitRecord } from "../reflectivity/reflFitRecord";
import { applyFitted } from "./reflWsModelOps";
import { fittedValues, type WsParamResult } from "./reflWsResults";
import { stripOf, type Strip } from "./reflWsStrip";

export interface StripPair {
  /** The first stack (the film). */
  first: Strip;
  /** The second stack (a second domain or a second stack of a mixture), or null. */
  second: Strip | null;
}

export function stripModel(model: WsModel | null, live: ReflFitResult | null, saved: ReflFitRecord | null): WsModel | null {
  if (live && model) return applyFitted(model, fittedValues(live.parameters as unknown as WsParamResult[]));
  const ws = saved?.model.ws;
  if (ws && saved) return applyFitted(ws, fittedValues(saved.result.parameters as unknown as WsParamResult[]));
  return model;
}

export function useReflWsStrip(model: WsModel | null, live: ReflFitResult | null, saved: ReflFitRecord | null, sample: SampleId): StripPair | null {
  return useMemo(() => {
    const m = stripModel(model, live, saved);
    if (!m) return null;
    return { first: stripOf(m.layers, m.repeats, sample), second: m.mixture ? stripOf(m.mixture.layers, m.mixture.repeats, sample) : null };
  }, [model, live, saved, sample]);
}
