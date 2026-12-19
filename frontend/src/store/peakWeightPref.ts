// The Peaks workshop's "weight by counting statistics" option for "Fit all together": each point is
// weighted by 1/sqrt(counts) (Poisson) instead of equally. OFF by default - an unweighted fit is what the
// workshop has always done, and a weighted one is a choice the user should see being made. A device
// preference in localStorage under ONE key, NOT in the project (like store/peakKa2Pref.ts): a project
// saves no new key for it; the table records how its fit was weighted (provenance.weighting).

import { create } from "zustand";

const KEY = "qz.peak-weight.v1";

function load(): boolean {
  try {
    return localStorage.getItem(KEY) === "1";
  } catch {
    return false;
  }
}

export const usePeakWeightPref = create<{ on: boolean; setOn: (on: boolean) => void }>((set) => ({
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
