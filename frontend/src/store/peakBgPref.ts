// The Peaks workshop's "choose the background degree from the data" option for "Fit all together". ON by
// default: a line cannot follow a scan with a falling low-angle background (La2NiO4), and the user rarely knows
// the degree to ask for; the fit then SHOWS the degree it used ("background degree 4, chosen from the data").
// Unticked, the degree typed in the box is used as typed and never changed. A device preference in
// localStorage under ONE key (like store/peakWeightPref.ts): a project saves no new key for it; the saved
// peak table records the degree used and whether it was chosen (provenance.bgAuto).

import { create } from "zustand";

const KEY = "qz.peak-bg-auto.v1";

function load(): boolean {
  try {
    return localStorage.getItem(KEY) !== "0";
  } catch {
    return true;
  }
}

export const usePeakBgPref = create<{ auto: boolean; setAuto: (auto: boolean) => void }>((set) => ({
  auto: load(),
  setAuto: (auto) => {
    try {
      localStorage.setItem(KEY, auto ? "1" : "0");
    } catch {
      // A blocked preference store must never block the fit.
    }
    set({ auto });
  },
}));
