// A phase identification as a saved Library result: what was found, how sure, every
// matched line, and the settings that produced it. Pure (lib/analysisResult contract).

import { ANALYSIS_RESULT_VERSION, type AnalysisResult, type AnalysisResultTable } from "./analysisResult";
import { analysisDataFingerprint } from "./analysisResultFreshness";
import { CONFIDENCE_LABEL, orList, phaseTitle, shortTitle } from "./phaseIdWording";
import { INPUTS_PARAM, recordedInputs } from "./resultInputsRecord";
import { PHASE_ID_RESULT } from "./toolResultKinds";
import type { Dataset } from "./types";
import type { XrdMatchResult } from "./xrdMatch";

/** The run's settings as the window shows them, kept with the result. */
export interface PhaseIdRecipe {
  peakSource: string;
  wavelengthA: number;
  toleranceDeg: number;
  sample: string;
  shift: string;
  substrate: string;
  elements: string;
  /** Where the candidates came from, in words. */
  candidates: string;
}

function tables(r: XrdMatchResult): AnalysisResultTable[] {
  return [
    {
      title: "Phases",
      columns: ["phase", "confidence", "figure of merit", "peaks matched", "strong lines matched", "strong lines expected", "shift (°)", "could also be"],
      rows: r.phases.map((p) => [
        phaseTitle(p), CONFIDENCE_LABEL[p.confidence], p.fom, p.n_matched, p.n_strong_observed, p.n_strong_lines, p.shift, p.alternatives.join(", "),
      ]),
    },
    {
      title: "Matched lines",
      columns: ["phase", "hkl", "2θ observed (°)", "2θ reference (°)", "Δ2θ (°)", "intensity observed", "intensity reference"],
      rows: r.phases.flatMap((p) => p.matches.map((m) => [
        shortTitle(p), m.label, m.two_theta, m.ref_two_theta, m.delta, m.obs_intensity, m.ref_intensity,
      ])),
    },
    {
      title: "Strong lines not observed",
      columns: ["phase", "hkl", "2θ (°)", "intensity reference"],
      rows: r.phases.flatMap((p) => p.missing_strong.map((m) => [shortTitle(p), m.label, m.two_theta, m.ref_intensity])),
    },
    {
      title: "Peaks not assigned to a phase",
      columns: ["2θ (°)", "d (Å)", "why"],
      rows: [
        ...r.unexplained.map((u): (string | number | null)[] => [u.two_theta, u.d, "no accepted phase explains it"]),
        ...r.excluded.map((e): (string | number | null)[] => [e.two_theta, null, `set aside: ${e.reason}`]),
      ],
    },
  ].filter((t) => t.rows.length > 0);
}

export function phaseIdAnalysisResult(
  id: string, source: Dataset, recipe: PhaseIdRecipe, r: XrdMatchResult, createdAt = new Date().toISOString(),
): AnalysisResult {
  const names = r.phases.map((p) => phaseTitle(p));
  return {
    version: ANALYSIS_RESULT_VERSION, id,
    name: `Phases · ${source.name}`,
    producer: { id: PHASE_ID_RESULT, label: "Phase identification", version: 1 },
    sources: [{ datasetId: source.id, role: "input" }], outputs: [],
    sourceFingerprint: analysisDataFingerprint(source),
    scalarValues: {
      Analysis: "Phase identification",
      Phases: names.join(" + "),
      "Unexplained peaks": r.unexplained.length,
      Interpretation: `Consistent with ${names.join(" + ")} among the ${r.n_searched} phases searched${r.unexplained.length ? `; ${r.unexplained.length} of ${r.n_peaks} peaks unexplained` : ""}.`,
    },
    parameters: { recipe: { ...recipe }, [INPUTS_PARAM]: recordedInputs([source], { xKey: undefined }) },
    tables: tables(r),
    warnings: [
      "A phase that was not among the candidates cannot be found, and the figure of merit is not an amount.",
      ...r.notes,
      ...r.phases.flatMap((p) => p.reasons.map((why) => `${shortTitle(p)}: ${why}`)),
      ...r.phases.filter((p) => p.alternatives.length).map((p) => `${shortTitle(p)} could also be ${orList(p.alternatives)}.`),
    ],
    createdAt,
  };
}
