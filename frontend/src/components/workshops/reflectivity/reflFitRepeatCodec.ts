// Reflectivity fit record, version 3: the repeat groups a request named (calc/refl_repeat.py).

import { Bad, index, isObj } from "./reflFitCodec";

/** Version 3: the fit used repeat groups (a superlattice). It is version 2 plus `request.repeats` and `model.ws.repeats`; a release that
 *  stops at version 2 skips the record, which keeps it from opening such a fit as a model with no repeats. */
export const REFL_FIT_RECORD_VERSION_REPEAT = 3;

/** One repeat group as the request named it (`calc/refl_repeat.py`): rows `first..last` of the stack, written `count` times. */
export interface RepeatSpec {
  first: number;
  last: number;
  count: number;
  stack?: "A" | "B";
}

export function decodeRepeatSpec(v: unknown): RepeatSpec {
  if (!isObj(v)) throw new Bad("repeat");
  const first = index(v.first);
  const last = index(v.last);
  const count = index(v.count);
  if (first == null || last == null || count == null || count < 1 || count > 500 || last < first) throw new Bad("repeat");
  return { first, last, count, ...(v.stack === "B" ? { stack: "B" as const } : {}) };
}

