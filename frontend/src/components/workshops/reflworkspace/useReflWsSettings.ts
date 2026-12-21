// Reflectometry workspace: the data settings every curve shares (x axis, Q
// window, weighting, resolution). A small store so they outlive the tab.

import { create } from "zustand";

import { DEFAULT_GRID, type QGrid } from "./reflWsSimulate";
import { DEFAULT_SETTINGS, type FitDataSettings } from "../reflectivity/reflFitData";

interface SettingsState {
  settings: FitDataSettings;
  /** The Q grid "Simulate R(Q)" uses. */
  grid: QGrid;
  setGrid: (p: Partial<QGrid>) => void;
  patch: (p: Partial<FitDataSettings>) => void;
  reset: (s?: FitDataSettings) => void;
}

export const useReflWsSettings = create<SettingsState>((set) => ({
  settings: DEFAULT_SETTINGS,
  grid: DEFAULT_GRID,
  setGrid: (p) => set((s) => ({ grid: { ...s.grid, ...p } })),
  patch: (p) => set((s) => ({ settings: { ...s.settings, ...p } })),
  reset: (settings = DEFAULT_SETTINGS) => set({ settings }),
}));
