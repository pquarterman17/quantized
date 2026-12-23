// Reflectometry workspace: view settings that change how the workspace SHOWS the model, never the model. A standalone store like
// store/reflWorkspace.ts. The magnetic unit is remembered between sessions; a stored value or a wire name is never in it.

import { create } from "zustand";

import { isErrorConvention, type ErrorConvention } from "../lib/reflErrors";
import { isMagUnit, type MagUnit } from "../lib/reflMagUnit";

const KEY = "qz.reflMagUnit";
const ERRORS_KEY = "qz.reflErrors";

function remembered(): MagUnit {
  try {
    const v = localStorage.getItem(KEY);
    return isMagUnit(v) ? v : "sld";
  } catch {
    return "sld";
  }
}

function rememberedErrors(): ErrorConvention {
  try {
    const v = localStorage.getItem(ERRORS_KEY);
    return isErrorConvention(v) ? v : "scaled";
  } catch {
    return "scaled";
  }
}

interface ReflWsViewState {
  /** Which standard errors the workspace shows and reports: scaled by the reduced chi-squared (default) or as refl1d. */
  errors: ErrorConvention;
  setErrors: (e: ErrorConvention) => void;
  /** The unit the magnetic SLD is shown in (table, axis, chips, tooltips); stored values stay in Å⁻². */
  magUnit: MagUnit;
  setMagUnit: (unit: MagUnit) => void;
}

export const useReflWsView = create<ReflWsViewState>((set) => ({
  errors: rememberedErrors(),
  setErrors: (errors) =>
    set((s) => {
      if (s.errors === errors) return s;
      try {
        localStorage.setItem(ERRORS_KEY, errors);
      } catch {
        /* not remembered */
      }
      return { errors };
    }),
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
