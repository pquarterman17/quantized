// Williamson-Hall's preset adapter (plans/PRESET_BAR_CONTRACT.md section 6),
// generic backend. The Reductions window holds five methods; this adapter is the
// Williamson-Hall one. A preset is the instrument and model settings: the X-ray
// wavelength, the Scherrer K factor and the instrumental broadening. The peak
// table (2theta and FWHM per peak) is DATA, the fitted peaks of one pattern, so
// it is never stored (P5): Apply says to enter or load the peaks. The 2θ window
// (owner decision 2026-12-13) IS a setting: it says which of the loaded peaks are
// fitted, so a preset without it would fit every loaded peak, a different answer.
// Schema 2 added it; presets live in this browser's localStorage (no `.dwk` key), and
// an older release locks a schema-2 preset ("needs a newer version"), never applying it
// without the window. No columns, no mode-dependent knobs, so nothing is hidden.
// Lazy: loaded with the preset bar and after a successful Fit.

import {
  checkNumberText, parseFields,
  type ApplyOutcome, type FieldCheck, type PresetAdapter,
} from "../../../lib/presetAdapter";
import { recordLastUsed } from "../../../lib/presetLastUsed";
import { williamsonHallWindowProblem, williamsonHallWindowText, williamsonHallWindowOf } from "../../../lib/williamsonHallWindow";
import type { WilliamsonHallState } from "./useWilliamsonHall";

export interface WilliamsonHallPreset {
  /** X-ray wavelength in angstrom. */
  wavelength: number;
  kFactor: number;
  /** Instrumental broadening in degrees (0 for none). */
  instrumentalBroadening: number;
  /** The 2θ window over the loaded peaks, as typed (blank = no end; both blank = every loaded peak). */
  twoThetaFrom: string;
  twoThetaTo: string;
}

/** The slice of the section the adapter reads and writes. */
export type WilliamsonHallHandle = Pick<
  WilliamsonHallState,
  "wavelength" | "kFactor" | "instrumentalBroadening" | "setWavelength" | "setKFactor" | "setInstrumentalBroadening"
  | "windowFrom" | "windowTo" | "setWindowFrom" | "setWindowTo"
>;

export const WILLIAMSON_HALL_WORKSHOP = "williamson-hall";
export const WILLIAMSON_HALL_SCHEMA = 2;

const positive: FieldCheck = (v) => (typeof v === "number" && Number.isFinite(v) && v > 0 ? null : "must be a positive number");
const nonNegative: FieldCheck = (v) => (typeof v === "number" && Number.isFinite(v) && v >= 0 ? null : "must be zero or a positive number");

const parseSettings = (raw: unknown): WilliamsonHallPreset | { error: string } => {
  const parsed = parseFields<WilliamsonHallPreset>(raw, {
    wavelength: positive, kFactor: positive, instrumentalBroadening: nonNegative,
    twoThetaFrom: checkNumberText(), twoThetaTo: checkNumberText(),
  });
  if ("error" in parsed) return parsed;
  const problem = williamsonHallWindowProblem(parsed.twoThetaFrom, parsed.twoThetaTo);
  return problem ? { error: `setting 'twoThetaFrom' / 'twoThetaTo': ${problem}` } : parsed;
};

export function presetFromPanel(p: Pick<WilliamsonHallHandle, "wavelength" | "kFactor" | "instrumentalBroadening" | "windowFrom" | "windowTo">): WilliamsonHallPreset {
  return {
    wavelength: p.wavelength, kFactor: p.kFactor, instrumentalBroadening: p.instrumentalBroadening,
    twoThetaFrom: p.windowFrom.trim(), twoThetaTo: p.windowTo.trim(),
  };
}

export function createWilliamsonHallAdapter(panel: WilliamsonHallHandle): PresetAdapter<WilliamsonHallPreset> {
  return {
    workshop: WILLIAMSON_HALL_WORKSHOP,
    label: "Williamson-Hall",
    runLabel: "Fit",
    schema: WILLIAMSON_HALL_SCHEMA,
    // 1 -> 2: schema 1 presets had no window, which meant every loaded peak: both ends blank.
    migrate: { 1: { run: (old) => ({ ...old, twoThetaFrom: "", twoThetaTo: "" }) } },
    defaults: () => ({ wavelength: 1.5406, kFactor: 0.9, instrumentalBroadening: 0, twoThetaFrom: "", twoThetaTo: "" }),
    parse: parseSettings,
    capture: () => presetFromPanel(panel),
    apply(s): ApplyOutcome {
      // A setter also retires the shown result and the fitted-peak caption, so only a value that changes is written.
      if (panel.wavelength !== s.wavelength) panel.setWavelength(s.wavelength);
      if (panel.kFactor !== s.kFactor) panel.setKFactor(s.kFactor);
      if (panel.instrumentalBroadening !== s.instrumentalBroadening) panel.setInstrumentalBroadening(s.instrumentalBroadening);
      if (panel.windowFrom.trim() !== s.twoThetaFrom) panel.setWindowFrom(s.twoThetaFrom);
      if (panel.windowTo.trim() !== s.twoThetaTo) panel.setWindowTo(s.twoThetaTo);
      return { ok: true, applied: Object.keys(s), skipped: [], notes: ["enter or load the peaks: a preset does not store them"] };
    },
    describe: (s) => {
      const window = williamsonHallWindowOf(s.twoThetaFrom, s.twoThetaTo);
      return `${s.wavelength} Å, K = ${s.kFactor}, instrument broadening ${s.instrumentalBroadening}°, ${window ? `2θ window ${williamsonHallWindowText(window)}` : "every loaded peak"}`;
    },
  };
}

/** After a successful Fit: remember the instrument settings as last used (only if they would read back). The 2θ window is
 *  NOT remembered: it picks peaks of ONE pattern, and "last used" is applied to whatever is opened next. A named preset keeps it. */
export function recordWilliamsonHallRun(settings: Omit<WilliamsonHallPreset, "twoThetaFrom" | "twoThetaTo">): void {
  const whole: WilliamsonHallPreset = { ...settings, twoThetaFrom: "", twoThetaTo: "" };
  if ("error" in parseSettings(whole)) return;
  recordLastUsed({ workshop: WILLIAMSON_HALL_WORKSHOP, schema: WILLIAMSON_HALL_SCHEMA }, whole);
}
