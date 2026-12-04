// The one gate every write of `datasets` passes (W22): a dataset that has a numeric missing-value code never reaches a
// subscriber (plot, fit recalculation, autosave) with the code's number in a cell. Wraps the store's `set` AND
// `useApp.setState` (the same function, which slices and outside callers use alike), so the codes are applied in the
// SAME state update that brings the data in, before any listener runs. The work itself is `store/missingSweep.ts` (a
// lazy chunk, lib/missingCodes.ts); this file holds the cheap check and the hand-off.
//
// A dataset can only hold a code once the chunk is loaded: a file with codes is read through `workspaceCodec()` or
// `openPickedFile` (both wait for it), the dialog and the Import Wizard import it. Should one arrive before it
// (not reachable today), the chunk is requested and its subscriber applies the codes as soon as it lands.

import type { StateCreator } from "zustand";

import { onLoadFailure, runLazy } from "../lib/runLazy";
import type { Dataset } from "../lib/types";

let sweep: ((ds: readonly Dataset[]) => Dataset[]) | null = null;

/** Called by `store/missingSweep.ts` when it loads. */
export const registerSweep = (f: typeof sweep): void => {
  sweep = f;
};

const coded = (d: Dataset): boolean => !!d.columnProps && Object.values(d.columnProps).some((p) => p.missing?.some((m) => typeof m === "number"));

export const withMissingCodes =
  <T extends { datasets: Dataset[] }>(init: StateCreator<T>): StateCreator<T> =>
  (set, get, api) => {
    const gated = ((p: unknown, r?: boolean) =>
      set(((s: T) => {
        const x = (typeof p === "function" ? (p as (t: T) => Partial<T>)(s) : p) as Partial<T> | null;
        const ds = x?.datasets;
        if (!ds || ds === s.datasets || !ds.some(coded)) return x;
        if (sweep) return { ...x, datasets: sweep(ds) };
        runLazy("Loading missing-value codes…", () => import("./missingSweep")).then(() => undefined, onLoadFailure);
        return x;
      }) as never, r as never)) as typeof set;
    api.setState = gated;
    return init(gated, get, api);
  };
