// Reflectometry workspace: the data settings every curve shares (x axis, Q
// window, weighting, resolution). A small store so they outlive the tab.

import { create } from "zustand";

import { DEFAULT_SETTINGS, type FitDataSettings } from "../reflectivity/reflFitData";

interface SettingsState {
  settings: FitDataSettings;
  patch: (p: Partial<FitDataSettings>) => void;
  reset: (s?: FitDataSettings) => void;
}

export const useReflWsSettings = create<SettingsState>((set) => ({
  settings: DEFAULT_SETTINGS,
  patch: (p) => set((s) => ({ settings: { ...s.settings, ...p } })),
  reset: (settings = DEFAULT_SETTINGS) => set({ settings }),
}));
