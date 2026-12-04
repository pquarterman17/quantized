// The one gate every write of `datasets` passes (W22): a dataset that has a numeric missing-value code never reaches a
// subscriber (plot, fit recalculation, autosave) with the code's number in a cell. Wraps the store's `set` AND
// `useApp.setState` (the same function, which slices and outside callers use alike), so the codes are applied in the
// SAME state update that brings the data in, before any listener runs. The work, and the check that a dataset has a
// code at all, is `store/missingSweep.ts` (a lazy chunk, lib/missingCodes.ts); this file holds only the hand-off.
//
// The chunk registers itself when it loads, and a code can only exist in a session where it has: a file with codes is
// read through `workspaceCodec()` or `openPickedFile` (both wait for the chunk), and the Missing-value dialog and the
// Import Wizard import it. Until then there is nothing to sweep and a write costs one null check.

import type { StateCreator } from "zustand";

import type { Dataset } from "../lib/types";

let sweep: ((ds: readonly Dataset[]) => Dataset[]) | null = null;

/** Called by `store/missingSweep.ts` when it loads. */
export const registerSweep = (f: typeof sweep): void => {
  sweep = f;
};

export const withMissingCodes =
  <T extends { datasets: Dataset[] }>(init: StateCreator<T>): StateCreator<T> =>
  (set, get, api) => {
    const gated = ((p: unknown, r?: boolean) =>
      set(((s: T) => {
        const x = (typeof p === "function" ? (p as (t: T) => Partial<T>)(s) : p) as Partial<T> | null;
        return sweep && x?.datasets && x.datasets !== s.datasets ? { ...x, datasets: sweep(x.datasets) } : x;
      }) as never, r as never)) as typeof set;
    api.setState = gated;
    return init(gated, get, api);
  };
