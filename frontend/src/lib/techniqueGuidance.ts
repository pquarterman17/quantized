// Technique guidance (GUI redesign 6.3): what the status-bar chip reads and when
// the "What is this?" banner asks. Pure; the correction itself is the existing
// `metadata.technique_override` (lib/windowLayout/analysisGuide), saved with the
// dataset.

import type { Dataset } from "./types";
import { SHORT_LABEL } from "./techniqueWorkflow";
import { effectiveTechnique, techniqueSuggestions, type TechniqueSuggestion } from "./windowLayout/analysisGuide";

/** The chip's text: "Unknown" until the import or the user has said what it is. */
export function chipLabel(ds: Dataset): string {
  const eff = effectiveTechnique(ds);
  return eff.source === "none" ? "Unknown" : SHORT_LABEL[eff.technique];
}

/** What the banner offers, strongest first; empty means it does not ask. It asks
 *  only about data read from a file or pasted (`importedAt`, set by those paths
 *  alone), when nothing is recorded and the columns merely suggest a technique.
 *  A data set the app made (simulation, fit, copy, merge ...) is never asked about. */
export function askCandidates(ds: Dataset | undefined): TechniqueSuggestion[] {
  if (!ds?.importedAt || ds.pending || ds.derivedFrom || ds.analysisRecipe || effectiveTechnique(ds).source !== "none") return [];
  return techniqueSuggestions(ds);
}
