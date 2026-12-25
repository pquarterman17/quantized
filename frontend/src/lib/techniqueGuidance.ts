// Technique guidance (GUI redesign 6.3): what the status-bar chip reads and when
// the "What is this?" banner asks. Pure; the correction itself is the existing
// `metadata.technique_override` (lib/windowLayout/analysisGuide), saved with the
// dataset.

import type { Dataset, Technique } from "./types";
import { effectiveTechnique, techniqueSuggestions, type TechniqueSuggestion } from "./windowLayout/analysisGuide";

export const SHORT_LABEL: Readonly<Record<Technique, string>> = {
  "xrd.powder": "XRD",
  "xrd.rsm": "XRD map",
  reflectometry: "Reflectivity",
  sans: "SANS",
  sims: "SIMS",
  "magnetometry.mvsh": "Magnetometry",
  "magnetometry.mvst": "Magnetometry",
  transport: "Transport",
  spectroscopy: "Spectroscopy",
  generic: "General",
};

/** The chip's text: "Unknown" until the import or the user has said what it is. */
export function chipLabel(ds: Dataset): string {
  const eff = effectiveTechnique(ds);
  return eff.source === "none" ? "Unknown" : SHORT_LABEL[eff.technique];
}

/** What the banner offers, strongest first; empty means it does not ask. It asks
 *  only when nothing is recorded and the columns merely suggest a technique, never
 *  about a worksheet the app derived itself. */
export function askCandidates(ds: Dataset | undefined): TechniqueSuggestion[] {
  if (!ds || ds.pending || ds.derivedFrom || ds.analysisRecipe || effectiveTechnique(ds).source !== "none") return [];
  return techniqueSuggestions(ds);
}
