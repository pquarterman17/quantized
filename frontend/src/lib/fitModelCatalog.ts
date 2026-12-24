// Curve Fit's model list, grouped the way Origin's Fitting Function Organizer
// groups it (re-audit #14). The backend registry (calc/fit_models*.py) holds
// Quantized's own models next to Origin's built-ins under their Origin names,
// and a flat 72-entry list read as near-duplicates: "Exponential Decay" /
// "ExpDec1" / "ExpDecay1", "Gaussian" / "Gauss", "Poly5" next to "Poly 6".
//
// Nothing is renamed or removed: a saved fit, recipe or project names a model
// by its registry name, which stays the option's value. Only what the picker
// SHOWS changes:
//   - each model sits under its Origin category (Quantized's own physics
//     models under their own headings, after Origin's);
//   - a Quantized model that draws EXACTLY the same curve as an Origin
//     built-in says so ("= ExpDec1"), and one that is a special case says
//     how ("GaussAmp with y0 = 0"); a differing form says what differs;
//   - Origin's "Poly5" is shown as "Poly 5", matching "Poly 6" … "Poly 8".
// Every alias below was checked against the model functions' formulas.

import type { FitModel } from "./types";

/** Registry category -> the picker's group heading (Origin's names first). */
const GROUP_OF: Record<string, string> = {
  Linear: "Polynomial",
  Polynomial: "Polynomial",
  Exponential: "Exponential",
  Decay: "Exponential",
  Growth: "Exponential",
  "Growth/Sigmoidal": "Growth/Sigmoidal",
  Sigmoid: "Growth/Sigmoidal",
  "Peak Functions": "Peak Functions",
  Peak: "Peak Functions",
  Power: "Power",
  Waveform: "Waveform",
  Magnetic: "Magnetism",
  Hysteresis: "Magnetic hysteresis",
  Thermal: "Thermal",
  Other: "Other",
};

/** Group order: Origin's categories, then Quantized's own, then anything new. */
const GROUP_ORDER = [
  "Polynomial",
  "Exponential",
  "Growth/Sigmoidal",
  "Peak Functions",
  "Power",
  "Waveform",
  "Magnetism",
  "Magnetic hysteresis",
  "Thermal",
  "Other",
];

/** What the picker shows for a registry name, when it is not the name itself. */
const DISPLAY: Record<string, string> = {
  // Same curve as the Origin built-in, but NOT interchangeable: other
  // parameters in another order (Quick Fit fits "Exponential Decay"), so both
  // stay listed and the hint names the twin -- searching either name finds both.
  "Exponential Decay": "Exponential Decay (ExpDec1's curve; A, τ, C)",
  "Exponential Growth": "Exponential Growth (ExpGro1's curve; A, τ, C)",
  "Bi-exponential Decay": "Bi-exponential Decay (ExpDec2's curve; A₁, τ₁, A₂, τ₂, C)",
  ExpDecay1: "ExpDecay1 (ExpDec1 with an x0 offset)",
  ExpDecay2: "ExpDecay2 (ExpDec2 with an x0 offset)",
  ExpDecay3: "ExpDecay3 (ExpDec3 with an x0 offset)",
  ExpGrow1: "ExpGrow1 (ExpGro1 with an x0 offset)",
  ExpGrow2: "ExpGrow2 (ExpGro2 with an x0 offset)",
  Gaussian: "Gaussian (height form; GaussAmp with y0 = 0)",
  Gauss: "Gauss (area form)",
  Lorentzian: "Lorentzian (height form)",
  Lorentz: "Lorentz (area form)",
  "Pseudo-Voigt": "Pseudo-Voigt (height form)",
  Logistic: "Logistic (exponential sigmoid in x)",
  "Logistic (Origin)": "Logistic (Origin: power of x)",
  Allometric: "Allometric (= Allometric1 for x > 0)",
  Poly5: "Poly 5",
  Poly: "Poly 9",
};

export interface ModelOption {
  value: string;
  label: string;
  /** Shown under the name in the picker, and searched. */
  formula?: string;
  nParams?: number;
}

export interface ModelGroup {
  group: string;
  options: ModelOption[];
}

/** The custom-equation entries as the picker's last heading. */
export const CUSTOM_GROUP = "Custom equations";

/** `groups` cut to `options` (by value), with any option no group holds (saved
 *  equations) under its own heading. For lists that offer only some models. */
export function restrictGroups(groups: readonly ModelGroup[], options: readonly ModelOption[]): ModelGroup[] {
  const wanted = new Set(options.map((o) => o.value));
  const grouped = groups
    .map((g) => ({ group: g.group, options: g.options.filter((o) => wanted.delete(o.value)) }))
    .filter((g) => g.options.length > 0);
  const rest = options.filter((o) => wanted.has(o.value));
  const heading = rest.every((o) => o.value.startsWith("custom:")) ? CUSTOM_GROUP : "Models";
  return rest.length ? [...grouped, { group: heading, options: rest }] : grouped;
}

/** The picker label for a registry model name. */
export function fitModelLabel(name: string): string {
  return DISPLAY[name] ?? name;
}

/** `models` under their headings, in Origin's order; registry order within a
 *  group. A category this file does not know keeps its own name, after the
 *  known ones — a new backend model is never dropped from the picker. */
export function groupFitModels(models: readonly FitModel[]): ModelGroup[] {
  const groups = new Map<string, ModelOption[]>();
  for (const m of models) {
    const group = GROUP_OF[m.category] ?? m.category ?? "Other";
    if (!groups.has(group)) groups.set(group, []);
    groups.get(group)!.push({ value: m.name, label: fitModelLabel(m.name), formula: m.formula, nParams: m.nParams });
  }
  const rank = (g: string) => (GROUP_ORDER.includes(g) ? GROUP_ORDER.indexOf(g) : GROUP_ORDER.length);
  return [...groups.entries()]
    .sort(([a], [b]) => rank(a) - rank(b))
    .map(([group, options]) => ({ group, options }));
}
