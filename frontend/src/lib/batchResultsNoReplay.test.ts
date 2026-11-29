// Hysteresis batch and SIMS region summary results have NO replay, on purpose, and say why. A batch result records the
// selection it ran over (the shared X range stays in each item); it reopens in no tool because a batch is a run over a
// worksheet selection, not one tool state a window can be put back into, and a row range means other points on each
// sheet (the batch refuses one: components/workshops/analysisselection/batchRange). The result panel offers no reopen for
// them and planReopen refuses with the reason; the rule stays in docs/analysis_range_contract.md "Known limits".

import { describe, expect, it } from "vitest";

import { ANALYSIS_RESULT_VERSION, type AnalysisResult } from "./analysisResult";
import { analysisSelectionSnapshot, type AnalysisSelection } from "./analysisSelection";
import { COMMIT_KEY_PARAM } from "./committedOutputGraph";
import { planReopen, REOPEN_TOOLS } from "./committedOutputReopen";

const base = (producer: AnalysisResult["producer"], over: Partial<AnalysisResult>): AnalysisResult => ({
  version: ANALYSIS_RESULT_VERSION, id: "r1", name: "r", producer, sources: [{ datasetId: "d1", role: "input" }], outputs: [], warnings: [],
  createdAt: "2026-11-29T00:00:00Z", ...over,
} as AnalysisResult);

describe("batch results have no replay", () => {
  it("a hysteresis batch (an analysis-batch result, no output worksheet) does not reopen", () => {
    expect(REOPEN_TOOLS["analysis-batch"]).toBeUndefined();
    const plan = planReopen(base({ id: "analysis-batch", label: "Hysteresis comparison", version: 1 }, {}), []);
    expect(plan).toMatchObject({ ok: false, reason: "Only a committed analysis output reopens in its tool." });
  });

  it("a SIMS region summary worksheet does not reopen, and says to run the tool again", () => {
    expect(REOPEN_TOOLS["sims-region-batch-summary"]).toBeUndefined();
    const result = base({ id: "sims-region-batch-summary", label: "SIMS region summary", version: 1 }, {
      outputs: [{ datasetId: "out", role: "linked-worksheet" }] as AnalysisResult["outputs"], parameters: { [COMMIT_KEY_PARAM]: "k" },
    });
    expect(planReopen(result, [])).toMatchObject({ ok: false, reason: expect.stringMatching(/SIMS region summary outputs cannot reopen in their tool yet; run the tool again/) });
  });

  it("the batch result still records the shared X range it ran over", () => {
    const selection = {
      version: 1, source: "tool-default", createdAt: "x",
      items: [{ datasetId: "d1", xKey: null, yKeys: [0], errorBindings: [], errorKeys: {}, factorKeys: [], rowIds: null, range: { lo: 1, hi: 5, source: "typed" }, roi: null }],
    } as unknown as AnalysisSelection;
    expect(analysisSelectionSnapshot(selection).items[0]?.range).toEqual({ lo: 1, hi: 5, source: "typed" });
  });
});
