// The Peaks workshop's X-ray source preferences: the "Fit Kα1/Kα2 doublets" option (ON by default;
// each peak is found and fitted as a tied Kα1 + Kα2 pair, Kα2 never counts as its own peak) and the
// anode ASSUMED when a pattern declares no wavelength (Cu by default; "off" assumes none). A device
// preference kept in localStorage under ONE key (a JSON object; the legacy "0" / "1" values still
// load), NOT in the project (like store/peakComponentsPref.ts): a project saves no new key for it.

import { create } from "zustand";

const KEY = "qz.peak-ka2.v1";

/** The anode names of `GET /api/peaks/xray-sources`, or "off" (assume no source). */
export const DEFAULT_ANODE = "Cu";

interface Pref { on: boolean; anode: string }

function load(): Pref {
  try {
    const raw = localStorage.getItem(KEY);
    if (raw === null || raw === "1") return { on: true, anode: DEFAULT_ANODE };
    if (raw === "0") return { on: false, anode: DEFAULT_ANODE };
    const p = JSON.parse(raw) as Partial<Pref>;
    return { on: p.on !== false, anode: typeof p.anode === "string" && p.anode ? p.anode : DEFAULT_ANODE };
  } catch {
    return { on: true, anode: DEFAULT_ANODE };
  }
}

function save(p: Pref): void {
  try {
    localStorage.setItem(KEY, JSON.stringify(p));
  } catch {
    // A blocked preference store must never block the fit.
  }
}

export const usePeakKa2Pref = create<Pref & { setOn: (on: boolean) => void; setAnode: (anode: string) => void }>(
  (set, get) => ({
    ...load(),
    setOn: (on) => { save({ on, anode: get().anode }); set({ on }); },
    setAnode: (anode) => { save({ on: get().on, anode }); set({ anode }); },
  }),
);
