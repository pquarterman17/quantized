// Steps recorded before a reshape kept its X description (`xMeta`) replay as they were recorded.
// A new step carries the mark.

import type { TransformParams } from "./transformRun";
import type { DataStruct } from "./types";
import { X_AXIS_KEYS } from "./xAxisMeta";

/** A Stack / Unstack / Join result, without the X description it did not have when an unmarked step was recorded.
 *  (A text-key join always named its row-number X.) */
export function xKept(data: DataStruct, p: { xMeta?: true }): DataStruct {
  if (p.xMeta || data.metadata.join_key === "text") return data;
  const metadata = { ...data.metadata };
  for (const k of X_AXIS_KEYS) delete metadata[k];
  return { ...data, metadata };
}

/** `p` as a NEW step records it. */
export function currentStep<T extends TransformParams>(p: T): T {
  return p.op === "stack" || p.op === "unstack" || p.op === "join" ? { ...p, xMeta: true } : p;
}
