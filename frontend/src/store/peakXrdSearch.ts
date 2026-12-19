// Per-dataset choice to run the powder-XRD peak search on data that is not typed xrd.powder (a CSV or
// generic export of a 2θ scan). Session-only: a project saves no key for it. `undefined` = not chosen,
// so the default (on when the X column is clearly 2θ, lib in components/workshops/peaks/peakSource.ts) applies.

import { create } from "zustand";

export const usePeakXrdSearch = create<{ byId: Record<string, boolean>; set: (id: string, on: boolean) => void }>(
  (set) => ({ byId: {}, set: (id, on) => set((s) => ({ byId: { ...s.byId, [id]: on } })) }),
);
