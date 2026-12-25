// Steps recorded before the worksheet audit replay as they were recorded: the
// expected values are what those recordings held, written out by hand.
import { beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("./api/datasetAlgebra", () => ({ datasetAlgebra: vi.fn() }));

import { useApp } from "../store/useApp";
import { commitTransformOutput } from "../store/commitTransformOutput";
import { bindSignalRecipe, dataXUnit, type SignalAnalysisRecipe } from "./signalRecipe";
import { computeTransform, transformParamsOf } from "./transformRun";
import type { Dataset } from "./types";

const sheet: Dataset = {
  id: "a", name: "a",
  data: { time: [100, 200], values: [[1, 2], [3, 4]], labels: ["m1", "m2"], units: ["emu", "emu"], metadata: { x_column_name: "Field", x_column_unit: "Oe" } },
};
const recipe = (label: string, unit: string, xUnit: string) => ({
  kind: "correction", operation: "First derivative", channels: [{ index: 0, label, unit }], xUnit, params: {},
}) as unknown as SignalAnalysisRecipe;

beforeEach(() => {
  useApp.setState({ datasets: [sheet], activeId: "a", selectedIds: ["a"], macroRecording: true, macroSteps: [], analysisResults: [], history: [], future: [] });
});

describe("a recorded Stack step and the steps after it", () => {
  it("an unmarked (older) step has no X unit, so a later step recorded on it still binds", async () => {
    const out = (await computeTransform({ op: "stack", channels: [0, 1] }, sheet, [])).data;
    const i = out.labels.length - 1;
    expect(dataXUnit(out)).toBe("");
    expect(() => bindSignalRecipe(recipe(out.labels[i], out.units[i], ""), out)).not.toThrow();
  });

  it("a new step is recorded with the mark and replays with the X unit", async () => {
    await commitTransformOutput(useApp.getState, { op: "stack", channels: [0, 1] }, "a");
    const recorded = useApp.getState().macroSteps[0]!.params as Record<string, unknown>;
    expect(recorded.xMeta).toBe(true);
    const replay = await computeTransform(transformParamsOf(recorded), sheet, []);
    expect(dataXUnit(replay.data)).toBe("Oe");
  });
});

describe("a derived unit recorded in its older spelling", () => {
  const data = { time: [1], values: [[1]], labels: ["M"], units: ["emu*Oe/g"], metadata: {} };
  it("binds", () => {
    expect(() => bindSignalRecipe(recipe("M", "emu/g*Oe", ""), data)).not.toThrow();
  });
  it("still refuses a different unit", () => {
    expect(() => bindSignalRecipe(recipe("M", "emu*g/Oe", ""), data)).toThrow(/changed units/);
  });
});
