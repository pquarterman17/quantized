// The exported script checks its input against the columns the steps were recorded on.
import { describe, expect, it } from "vitest";

import { noteRecordingStarted, noteStepRecorded } from "./pipelineSource";
import { pipelineToScript } from "./pipelineScript";
import { noteTemplateLoaded } from "./pipelineSourceLookup";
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

  it("still checks when steps after a transform were recorded on its output", () => {
    const steps = [makeStep("transform", "m", "", { op: "sigop", method: "median", channels: [0], args: {} }), makeStep("fit", "Fit", "", { model: "Linear", yKey: 0, p0: null })];
    noteRecordingStarted();
    noteStepRecorded(steps[0].id, sheet);
    noteStepRecorded(steps[1].id, { ...sheet, id: "out" });
    expect(pipelineToScript(steps)).toContain("qz.check_input(data, ");
  });

  it("passes on what a loaded older recipe says about its input's width", () => {
    const steps = [makeStep("expression", "s", "", { name: "s", expr: "A" }), makeStep("fit", "Fit", "", { model: "Linear", yKey: 3, p0: null })];
    const expects = { columns: [{ name: "M", unit: "emu", required: true }], metadata: [] };
    noteTemplateLoaded("old", expects);
    expect(pipelineToScript(steps)).toContain('"widthBounds": [3, 3, 3]');
    noteTemplateLoaded("new", { ...expects, fullWidth: true });
    expect(pipelineToScript(steps)).not.toContain("widthBounds");
  });

  it("leaves a null correction setting out, and refuses a file as its own background", () => {
    const script = pipelineToScript([makeStep("correction", "c", "", { params: { yOff: null, xOff: 1 }, bg: { datasetId: "b" } })]);
    expect(script).toContain('{"xOff": 1}');
    expect(script).toContain("is also its own --background");
  });

  it("expects the units of the file, not those a recorded correction converted them to", () => {
    const steps = [makeStep("correction", "c", "", { params: { isMag: true, fieldUnit: "T" } }), makeStep("fit", "Fit", "", { model: "Linear", yKey: 0, p0: null })];
    const file = { time: [1], values: [[2]], labels: ["M"], units: ["emu"], metadata: { x_column_name: "H", x_column_unit: "Oe" } };
    const corrected: Dataset = { id: "d", name: "d", raw: file, data: { ...file, units: ["emu/g"], metadata: { x_column_name: "H", x_column_unit: "T" } } };
    noteRecordingStarted();
    for (const s of steps) noteStepRecorded(s.id, corrected);
    const script = pipelineToScript(steps);
    expect(script).toContain('"x": {"name": "H", "unit": "Oe"}');
    expect(script).toContain('{"name": "M", "unit": "emu", "required": True}');
  });
});
