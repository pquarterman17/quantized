// The exported script checks its input against the columns the steps were recorded on.
import { describe, expect, it } from "vitest";

import { noteRecordingStarted, noteStepRecorded } from "./pipelineSource";
import { pipelineToScript } from "./pipelineScript";
import { makeStep } from "./pipelineStep";
import type { Dataset } from "./types";

const sheet: Dataset = { id: "d", name: "d", data: { time: [1], values: [[2]], labels: ["M"], units: ["emu"], metadata: {} } };

describe("pipelineToScript", () => {
  it("checks the input's columns before any step reads one", () => {
    const steps = [makeStep("fit", "Fit", "", { model: "Linear", yKey: 0, p0: null })];
    noteRecordingStarted();
    noteStepRecorded(steps[0].id, sheet);
    const script = pipelineToScript(steps);
    const at = script.indexOf("qz.check_input(data, ");
    expect(at).toBeGreaterThan(0);
    expect(at).toBeLessThan(script.indexOf("qz.fit_model("));
    expect(script).toContain('{"name": "M", "unit": "emu", "required": True}');
  });
});
