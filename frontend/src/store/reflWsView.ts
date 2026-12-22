// Reflectometry workspace: view settings that change how a plot SHOWS the model, never the model. A standalone store like
// store/reflWorkspace.ts. Not persisted yet (the workspace's remembered layout comes with the left side).

import { create } from "zustand";

import type { MagUnit } from "../lib/reflMagUnit";

interface ReflWsViewState {
  /** The unit the magnetic SLD is shown in (axis, chips, tooltips, exports); stored values stay in Å⁻². */
  magUnit: MagUnit;
  setMagUnit: (unit: MagUnit) => void;
}

export const useReflWsView = create<ReflWsViewState>((set) => ({
  magUnit: "sld",
  setMagUnit: (magUnit) => set((s) => (s.magUnit === magUnit ? s : { magUnit })),
}));
