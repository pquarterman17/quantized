// The Peaks workshop's "Fit Kα1/Kα2 doublets" option: when the file declares both source lines,
// each peak is found and fitted as a tied Kα1 + Kα2 pair (Kα2 never counts as its own peak).
// ON by default; only an explicit "0" turns it off. A device preference kept in localStorage,
// NOT in the project (like store/peakComponentsPref.ts): a project saves no new key for it.

import { create } from "zustand";

const KEY = "qz.peak-ka2.v1";

function load(): boolean {
  try {
    return localStorage.getItem(KEY) !== "0";
  } catch {
    return true;
  }
}

export const usePeakKa2Pref = create<{ on: boolean; setOn: (on: boolean) => void }>((set) => ({
  on: load(),
  setOn: (on) => {
    try {
      localStorage.setItem(KEY, on ? "1" : "0");
    } catch {
      // A blocked preference store must never block the fit.
    }
    set({ on });
  },
}));
