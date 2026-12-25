// A file a step cannot run on stops there, keeps nothing and reports no numbers (as `qz run` does).
import { beforeEach, describe, expect, it, vi } from "vitest";

import { makeStep } from "../../../lib/pipeline";
import { parseTemplate, serializeTemplate, toTemplate } from "../../../lib/template";
import type { DataStruct } from "../../../lib/types";
import { useApp } from "../../../store/useApp";
import { applyRecipe, runTemplateOnDataset } from "./runTemplate";

const fitModel = vi.fn(async () => ({ params: [1, 2], R2: 1, exitFlag: 1 }));
vi.mock("../../../store/toasts", () => ({ toast: vi.fn() }));
vi.mock("../../../lib/api", async (importOriginal) => ({
  ...(await importOriginal<typeof import("../../../lib/api")>()),
  fitModel: () => fitModel(),
  applyCorrections: vi.fn(async (req: { params: { yOff?: number }; dataset: DataStruct }) => {
    if (req.params.yOff === 99) throw new Error("refused by the server");
    return req.dataset;
  }),
  reportEmit: vi.fn(async () => ({ report: {} })),
}));

/** As a loaded template: its steps have their own ids. */
const template = (steps: Parameters<typeof toTemplate>[1]) => parseTemplate(serializeTemplate(toTemplate("t", steps, ["p0"])));
const data = (): DataStruct => ({ time: [1, 2, 3], values: [[1], [2], [3]], labels: ["a"], units: [""], metadata: {} });
const FIT = makeStep("fit", "fit", "", { model: "Linear", yKey: 0, p0: null });

beforeEach(() => {
  fitModel.mockClear();
  useApp.setState({ datasets: [{ id: "f", name: "f", data: data() }, { id: "bg", name: "bg", data: data() }], activeId: "f", macroRecording: false, macroSteps: [], pipelineRunning: false });
});

describe("a failed step in a run over files", () => {
  it("stops the file, takes back what earlier steps changed and reports no numbers", async () => {
    const steps = [
      makeStep("expression", "add", "", { name: "b", expr: "A*2" }),
      makeStep("correction", "bad", "", { params: { yOff: 99 } }),
      FIT,
    ];
    useApp.setState({ history: [], future: [] });
    const before = useApp.getState().datasets[0];
    const row = await runTemplateOnDataset(template(steps), "f", "f");
    expect(row.failed).toMatch(/refused by the server/);
    expect(row.values).toEqual([Number.NaN]);
    expect(fitModel).not.toHaveBeenCalled();
    expect(useApp.getState().datasets[0]).toBe(before);
    expect(useApp.getState().history).toEqual([]);
  });

  it("tells the recalculation that the file is back as it was", async () => {
    const seen: number[] = [];
    const touchDataset = useApp.getState().touchDataset;
    useApp.setState({ touchDataset: (id) => void seen.push(useApp.getState().datasets.find((d) => d.id === id)!.data.labels.length) });
    const steps = [makeStep("expression", "add", "", { name: "b", expr: "A*2" }), makeStep("correction", "bad", "", { params: { yOff: 99 } })];
    await runTemplateOnDataset(template(steps), "f", "f");
    useApp.setState({ touchDataset });
    expect(seen).toEqual([2, 1]);
  });

  it("does not apply an older recipe whose copy would be narrower than its recording", async () => {
    const steps = [...["s", "t", "u"].map((n) => makeStep("expression", n, "", { name: n, expr: "A*2" })), makeStep("fit", "fit", "", { model: "Linear", yKey: 4, p0: null })];
    const recipe = parseTemplate(serializeTemplate(toTemplate("t", steps, ["p0"], { expects: { columns: [{ name: "a", unit: "", required: true }], metadata: [] } })));
    const wide = { ...data(), values: [[1, 2, 3, 4], [2, 3, 4, 5], [3, 4, 5, 6]], labels: ["a", "b", "c", "d"], units: ["", "", "", ""] };
    useApp.setState({ datasets: [{ id: "f", name: "f", data: wide }] });
    const [result] = await applyRecipe(recipe, [{ datasetId: "f", bindings: [0] }], { ackUnits: false });
    expect([result.status, result.note]).toEqual(["refused", expect.stringMatching(/column the recipe adds/)]);
    expect(fitModel).not.toHaveBeenCalled();
  });

  it("does not subtract nothing from the background file itself", async () => {
    const steps = [makeStep("correction", "corr", "", { params: {}, bg: { datasetId: "bg", interp: "linear" } }), FIT];
    const row = await runTemplateOnDataset(template(steps), "bg", "bg");
    expect(row.failed).toMatch(/own background/);
    expect(fitModel).not.toHaveBeenCalled();
  });
});
