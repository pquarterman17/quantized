// Reflectometry workspace: the fit on show, kept outside the component so it
// survives leaving the tab (or closing the window) and coming back. Session
// only: it is never saved; a saved fit lives on its dataset as a record.
// It sits beside the model store rather than in it because it holds a
// ReflFitRecord, a type of the lazy reflectivity chunk that the model store
// (an eager layer) may not import.

import { create } from "zustand";

import type { WsMixture } from "../../../lib/reflWsModel";
import type { ReflFitResult } from "../../../lib/api/reflectivity";
import type { ReflFitRecord } from "../reflectivity/reflFitRecord";

/** The stamp the fit was launched under (see useReflFitFreshness). */
export interface LiveLaunch {
  key: string;
  data: Record<string, string>;
}

interface LiveState {
  result: ReflFitResult | null;
  record: ReflFitRecord | null;
  launched: LiveLaunch | null;
  curveIds: string[];
  /** Undo took the live fit away: the saved fits stay in the library, but none is on show until one is picked or a fit runs. */
  hideSaved: boolean;
  /** The second stack of a mixture that was turned off (kept, so turning it on again brings it back). */
  mixtureStash: WsMixture | null;
  set: (patch: Partial<Omit<LiveState, "set" | "clear">>) => void;
  clear: () => void;
}

export const useReflWsLive = create<LiveState>((set) => ({
  result: null,
  record: null,
  launched: null,
  curveIds: [],
  hideSaved: false,
  mixtureStash: null,
  set: (patch) => set(patch),
  clear: () => set({ result: null, record: null, launched: null, curveIds: [], hideSaved: false }),
}));
