// Reflectometry workspace: view settings that change how the workspace SHOWS the model, never the model. A standalone store like
// store/reflWorkspace.ts. The magnetic unit is remembered between sessions; a stored value or a wire name is never in it.

import { create } from "zustand";

import { isMagUnit, type MagUnit } from "../lib/reflMagUnit";

const KEY = "qz.reflMagUnit";

function remembered(): MagUnit {
  try {
    const v = localStorage.getItem(KEY);
    return isMagUnit(v) ? v : "sld";
  } catch {
    return "sld";
  }
}

interface ReflWsViewState {
  /** The unit the magnetic SLD is shown in (table, axis, chips, tooltips); stored values stay in Å⁻². */
  magUnit: MagUnit;
  setMagUnit: (unit: MagUnit) => void;
}

export const useReflWsView = create<ReflWsViewState>((set) => ({
  magUnit: remembered(),
  setMagUnit: (magUnit) =>
    set((s) => {
      if (s.magUnit === magUnit) return s;
      try {
        localStorage.setItem(KEY, magUnit);
      } catch {
        /* a full or blocked store only means it is not remembered */
      }
      return { magUnit };
    }),
}));
