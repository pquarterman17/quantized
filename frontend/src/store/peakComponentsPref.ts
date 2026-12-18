// The Peaks workshop's "Show peak components" option: with a joint fit on the plot, also draw each fitted
// peak and the baseline (lib/fitPartsOverlay.ts). OFF by default. A device preference kept in
// localStorage, NOT in the project: a project saves no new key for it, and reopening one redraws the
// components only when the option is on at that moment (components/workshops/peaks/peakFitRestore).

import { create } from "zustand";

const KEY = "qz.peak-components.v1";

function load(): boolean {
  try {
    return localStorage.getItem(KEY) === "1";
  } catch {
    return false;
  }
}

export const usePeakComponentsPref = create<{ show: boolean; setShow: (on: boolean) => void }>((set) => ({
  show: load(),
  setShow: (on) => {
    try {
      localStorage.setItem(KEY, on ? "1" : "0");
    } catch {
      // A blocked preference store must never block the fit.
    }
    set({ show: on });
  },
}));
