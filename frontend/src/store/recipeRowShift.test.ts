// Signal-transform recipes follow row edits (wave 40 lane row-shift-recipes). A recipe saved on rows 11 to 40 of a
// worksheet keeps reading those same DATA rows after rows are inserted or deleted above them, whether it is a linked
// output's recipe or a recorded pipeline step. The sheet is y = 3 + 0.5 x, x = row, so the rows a replay reads show in
// the values the backend is sent: x 10..39 has 30 values, sum 457.5, mean 15.25 (numpy: np.sum(3 + 0.5*np.arange(10, 40))).
// Rows 20 and 21 left out: 28 values, sum 431.0 (np.delete). The replay goes through the real entry points: Signal
// Processing's commit (createSignalWorksheetFromApp), the worksheet's row actions, recomputeDerivedSheet (what a recalc
// runs) and executeSteps (what Pipeline Studio runs). A fit step and a library template are asserted LEFT ALONE.
import { beforeEach, describe, expect, it, vi } from "vitest";

import { executeSteps } from "../components/workshops/pipeline/executeSteps";
import { applyCorrections, fitModel } from "../lib/api";
import { fitStepParams } from "../lib/fitStepParams";
import { toFitTemplate } from "../lib/fitTemplates";
import { makeStep } from "../lib/pipeline";
import { sanitizeSignalAnalysisRecipe, type SignalAnalysisRecipe } from "../lib/signalRecipe";
import { loadTemplates, saveTemplate } from "../lib/template";
import type { Dataset } from "../lib/types";
import { parseWorkspace, serializeWorkspace } from "../lib/workspace";
import { recomputeDerivedSheet } from "./derivedWorksheets";
import { createSignalWorksheetFromApp } from "./signalWorksheetCommand";
import { useApp } from "./useApp";

vi.mock("../lib/api", async (importOriginal) => ({ ...(await importOriginal<typeof import("../lib/api")>()), applyCorrections: vi.fn(), fitModel: vi.fn() }));

const N = 60;
const xs = Array.from({ length: N }, (_, i) => i);
const source = (): Dataset => ({ id: "d", name: "s.csv", data: { time: xs, values: xs.map((x) => [3 + 0.5 * x]), labels: ["y"], units: [""], metadata: {} } });
const smooth = (fitRange: unknown, extra: Record<string, unknown> = {}): SignalAnalysisRecipe => sanitizeSignalAnalysisRecipe({
  kind: "signal-correction", version: 1, operation: "Smooth", xUnit: "", channels: [{ index: 0, label: "y", unit: "" }],
  params: { signalChannels: [0], smoothEnabled: true, smoothMethod: "moving", smoothWindow: 3 }, fitRange, ...extra,
})!;
const sum = (v: number[]) => v.reduce((a, b) => a + b, 0);
const lastSent = () => {
  const calls = vi.mocked(applyCorrections).mock.calls;
  const dataset = (calls.at(-1)![0] as { dataset: { time: number[]; values: number[][] } }).dataset;
  return { x: dataset.time, y: dataset.values.map((r) => r[0]) };
};
const output = (id: string) => useApp.getState().datasets.find((d) => d.id === id)!;
const signalStep = () => useApp.getState().macroSteps.find((s) => s.kind === "transform")!;
/** The rows the step records (scripts, templates and other worksheets read these), and the moved copy for its own sheet. */
const stepRange = () => (signalStep().params as { recipe: SignalAnalysisRecipe }).recipe.fitRange;
const sheetRange = () => (signalStep().params as { input: { fitRange?: unknown } }).input.fitRange;
let outId = "";

/** Save: Signal Processing's commit on rows 11 to 40 (0-based 10..39), recording the step as the app does. */
async function save(fitRange: unknown = { rows: [10, 39] }): Promise<string> {
  const id = (await createSignalWorksheetFromApp("d", smooth(fitRange)))!;
  expect(id).toBeTruthy();
  const rows = (fitRange as { rows?: number[]; rowIds?: number[] }).rowIds ?? (fitRange as { rows?: number[] }).rows ?? [10, 39];
  const want = (fitRange as { rowIds?: number[] }).rowIds ?? xs.slice(rows[0], rows[1] + 1);
  expect(lastSent().x).toEqual(want);
  if (want.length === 30) expect(sum(lastSent().y)).toBeCloseTo(457.5, 9);
  return id;
}
async function replay() {
  await recomputeDerivedSheet(useApp.getState, output(outId));
  return lastSent();
}

beforeEach(() => {
  vi.mocked(applyCorrections).mockReset().mockImplementation((async ({ dataset }: { dataset: unknown }) => structuredClone(dataset)) as never);
  vi.mocked(fitModel).mockReset().mockImplementation((async (req: { x: number[] }) => ({ params: [3, 0.5], errors: [0, 0], R2: 1, RMSE: 0, nPoints: req.x.length, nFree: 2, yFit: req.x })) as never);
  localStorage.clear();
  useApp.setState({
    datasets: [source()], activeId: "d", selectedIds: ["d"], xKey: null, yKeys: [0], namedRanges: [], plotWindows: [], analysisResults: [],
    history: [], future: [], status: "", staleDatasets: [], macroSteps: [], macroRecording: true, recalcMode: "manual",
  });
});

describe("a linked signal output follows rows inserted or deleted above its rows", () => {
  it("5 rows inserted at the top: the recipe moves to rows 16-45, and the recalculation reads x 10..39 as before", async () => {
    outId = await save();
    useApp.getState().insertRows("d", 0, 5);
    expect(output(outId).analysisRecipe?.fitRange).toEqual({ rows: [15, 44] });
    const sent = await replay();
    expect(sent.x).toEqual(xs.slice(10, 40));
    expect(sum(sent.y)).toBeCloseTo(457.5, 9);
    expect(sum(sent.y) / sent.y.length).toBeCloseTo(15.25, 12);
  });

  it("5 rows deleted above: rows 6-35", async () => {
    outId = await save();
    useApp.getState().deleteRows("d", [0, 1, 2, 3, 4]);
    expect(output(outId).analysisRecipe?.fitRange).toEqual({ rows: [5, 34] });
    expect(sum((await replay()).y)).toBeCloseTo(457.5, 9);
  });

  it("rows deleted INSIDE shrink the window as a saved result does, and the survivors are what is read", async () => {
    outId = await save();
    useApp.getState().deleteRows("d", [20, 21]);
    expect(output(outId).analysisRecipe?.fitRange).toEqual({ rows: [10, 37] });
    const sent = await replay();
    expect(sent.y).toHaveLength(28);
    expect(sum(sent.y)).toBeCloseTo(431.0, 9);
  });

  it("picked rows move too", async () => {
    outId = await save({ rowIds: [12, 20, 30] });
    useApp.getState().insertRows("d", 0, 2);
    expect(output(outId).analysisRecipe?.fitRange).toEqual({ rowIds: [14, 22, 32] });
    expect((await replay()).x).toEqual([12, 20, 30]);
  });

  it("an X span is not a position: an edit leaves it alone", async () => {
    outId = await save({ x: [10, 39] });
    useApp.getState().insertRows("d", 0, 5);
    expect(output(outId).analysisRecipe?.fitRange).toEqual({ x: [10, 39] });
    expect((await replay()).x).toEqual(xs.slice(10, 40));
  });

  it("every recorded row deleted: the recipe says its rows moved and the recalculation refuses, never reading other rows", async () => {
    outId = await save();
    useApp.getState().deleteRows("d", xs.slice(10, 40));
    expect(output(outId).analysisRecipe?.fitRange).toEqual({ rows: [-1, -1] });
    vi.mocked(applyCorrections).mockClear();
    await expect(replay()).rejects.toThrow(/its rows moved since this result was saved/);
    expect(applyCorrections).not.toHaveBeenCalled();
  });

  it("one undo restores the recipe and the step exactly, one redo moves them again", async () => {
    outId = await save();
    useApp.getState().insertRows("d", 0, 5);
    expect(stepRange()).toEqual({ rows: [10, 39] }); // the recorded rows never move
    expect(sheetRange()).toEqual({ rows: [15, 44] });
    useApp.getState().undo();
    expect(output(outId).analysisRecipe?.fitRange).toEqual({ rows: [10, 39] });
    expect(stepRange()).toEqual({ rows: [10, 39] });
    expect(sheetRange()).toBeUndefined();
    expect(useApp.getState().datasets.find((d) => d.id === "d")!.data.time).toHaveLength(N);
    useApp.getState().redo();
    expect(output(outId).analysisRecipe?.fitRange).toEqual({ rows: [15, 44] });
    expect(sheetRange()).toEqual({ rows: [15, 44] });
  });

  it("a .dwk round trip keeps the moved window, and the moved marker too", async () => {
    outId = await save();
    useApp.getState().insertRows("d", 0, 5);
    const back = parseWorkspace(serializeWorkspace(useApp.getState() as never));
    expect(back.datasets.find((d) => d.id === outId)!.analysisRecipe?.fitRange).toEqual({ rows: [15, 44] });
    const backParams = back.macroSteps.find((s) => s.kind === "transform")!.params as { recipe: SignalAnalysisRecipe; input: { fitRange?: unknown } };
    expect(backParams.input.fitRange).toEqual({ rows: [15, 44] });
    expect(backParams.recipe.fitRange).toEqual({ rows: [10, 39] });
    useApp.getState().deleteRows("d", xs.slice(15, 45));
    const gone = parseWorkspace(serializeWorkspace(useApp.getState() as never));
    expect(gone.datasets.find((d) => d.id === outId)!.analysisRecipe?.fitRange).toEqual({ rows: [-1, -1] });
  });
});

describe("a recorded signal step follows the rows of the worksheet it ran on", () => {
  it("Pipeline Studio's replay on the same worksheet after 5 rows were inserted reads x 10..39", async () => {
    outId = await save();
    useApp.getState().insertRows("d", 0, 5);
    const steps = useApp.getState().macroSteps.filter((s) => s.kind === "transform");
    expect(sheetRange()).toEqual({ rows: [15, 44] });
    vi.mocked(applyCorrections).mockClear();
    const { log } = await executeSteps(steps, "d");
    expect(log[steps[0]!.id]!.status).toBe("ok");
    expect(lastSent().x).toEqual(xs.slice(10, 40));
    expect(sum(lastSent().y)).toBeCloseTo(457.5, 9);
  });

  it("a step recorded on another worksheet is left alone; a two-source recipe follows only the sheet its window is about (store/twoSourceWindow.test.ts has the rest)", async () => {
    outId = await save();
    const other = { ...useApp.getState().macroSteps[0]!, id: "other", params: { ...useApp.getState().macroSteps[0]!.params, input: { id: "zz", name: "z" } } };
    const spectral = { ...smooth({ rows: [10, 39] }), secondarySource: { datasetId: "e", datasetName: "e" } } as unknown as Dataset["analysisRecipe"];
    useApp.setState({ macroSteps: [...useApp.getState().macroSteps, other], datasets: [...useApp.getState().datasets, { ...source(), id: "sp", derivedFrom: { datasetId: "d", pipeline: "x" }, analysisRecipe: spectral }] });
    useApp.getState().insertRows("d", 0, 5);
    expect((other.params as unknown as { recipe: SignalAnalysisRecipe }).recipe.fitRange).toEqual({ rows: [10, 39] });
    expect((other.params as unknown as { input: { fitRange?: unknown } }).input.fitRange).toBeUndefined();
    const kept = useApp.getState().macroSteps.find((s) => s.id === "other")!;
    expect(kept).toBe(other);
    // The recipe's window is the FIRST sheet's ("d", its derivedFrom), so it moves with d's rows; the second sheet "e" was not edited.
    expect(output("sp").analysisRecipe).toMatchObject({ fitRange: { rows: [15, 44] }, secondarySource: { datasetId: "e" } });
    expect((output("sp").analysisRecipe as unknown as { secondarySource: { fitRange?: unknown } }).secondarySource.fitRange).toBeUndefined();
  });
});

describe("what is not bound to one worksheet is not shifted", () => {
  it("a fit step records its rows with a row count, so its replay refuses after an insert instead of reading other rows", async () => {
    const spec = { model: "Linear", xKey: null, yKey: 0, params: [3, 0.5], rowIds: xs.slice(10, 40), sourceRowCount: N, fitRange: { rows: [10, 39] as [number, number], rowIds: xs.slice(10, 40) } };
    const step = makeStep("fit", "Fit", "qz.fit()", fitStepParams("Linear", spec as never));
    useApp.setState({ macroSteps: [step] });
    useApp.getState().insertRows("d", 0, 5);
    expect(useApp.getState().macroSteps[0]).toBe(step);
    const { log } = await executeSteps([step], "d");
    expect(log[step.id]!.status).toBe("failed");
    expect(log[step.id]!.note).toMatch(/no longer match the worksheet \(65 rows now, 60 when fitted\)/);
    expect(fitModel).not.toHaveBeenCalled();
  });

  it("a Curve Fit template in the library keeps rows 11 to 40: they mean those rows of whatever it is applied to", () => {
    const template = toFitTemplate("rows 11-40", { version: 2, model: "Linear", weight: "none", rows: [], rowRange: { from: 10, to: 39 } });
    saveTemplate(template);
    const held = () => loadTemplates().find((t) => t.name === "rows 11-40")!.steps.map((s) => s.params);
    expect(held()[0]).toMatchObject({ fitTemplate: { rowRange: { from: 10, to: 39 } } });
    const before = held();
    useApp.getState().insertRows("d", 0, 5);
    expect(held()).toEqual(before); // the step ids are minted on each load; the params are what matter
  });
});

describe("a recorded step's moved rows belong to its own worksheet only", () => {
  const sheetB = (): Dataset => ({ id: "b", name: "b.csv", data: { time: xs, values: xs.map((x) => [100 + x]), labels: ["y"], units: [""], metadata: {} } });
  const transformSteps = () => useApp.getState().macroSteps.filter((s) => s.kind === "transform");
  const run = async (target: string, steps = transformSteps()) => {
    vi.mocked(applyCorrections).mockClear();
    const { log } = await executeSteps(steps, target);
    expect(log[steps[0]!.id]!.status).toBe("ok");
    return lastSent();
  };
  const recordThenInsert = async () => {
    outId = await save();
    useApp.setState({ datasets: [...useApp.getState().datasets, sheetB()] });
    useApp.getState().insertRows("d", 0, 5); // rows are inserted at the top of A only
  };

  it("run on another worksheet: its own rows 11 to 40, as recorded", async () => {
    await recordThenInsert();
    const sent = await run("b");
    expect(sent.x).toEqual(xs.slice(10, 40));
    expect(sum(sent.y)).toBeCloseTo(3735, 9); // np.sum(100 + np.arange(10, 40))
  });

  it("run on the worksheet it was recorded on: the rows it was recorded on", async () => {
    await recordThenInsert();
    const sent = await run("d");
    expect(sent.x).toEqual(xs.slice(10, 40));
    expect(sum(sent.y)).toBeCloseTo(457.5, 9);
  });

  it("a template saved after the edit carries the recorded rows only, and runs on a fresh dataset at rows 11 to 40", async () => {
    await recordThenInsert();
    const { toTemplate, serializeTemplate, parseTemplate } = await import("../lib/template");
    const template = parseTemplate(serializeTemplate(toTemplate("t", useApp.getState().macroSteps, [])));
    const params = template.steps.find((s) => s.kind === "transform")!.params as { recipe: SignalAnalysisRecipe; input: { fitRange?: unknown } };
    expect(params.input.fitRange).toBeUndefined();
    expect(params.recipe.fitRange).toEqual({ rows: [10, 39] });
    useApp.setState({ datasets: [...useApp.getState().datasets, { ...sheetB(), id: "fresh" }] });
    expect((await run("fresh", template.steps.filter((s) => s.kind === "transform"))).x).toEqual(xs.slice(10, 40));
  });

  it("editing the step's range after a row edit is what runs on its own sheet", async () => {
    await recordThenInsert();
    const { renderHook } = await import("@testing-library/react");
    const { usePipeline } = await import("../components/workshops/pipeline/usePipeline");
    const { result } = renderHook(() => usePipeline());
    const st = signalStep();
    const recipe = (st.params as { recipe: SignalAnalysisRecipe }).recipe;
    result.current.editStep(st.id, { ...st.params, recipe: { ...recipe, fitRange: { rows: [20, 29] } } });
    expect(sheetRange()).toBeUndefined();
    expect((await run("d")).x).toEqual(xs.slice(15, 25)); // rows 21-30 of A as it is now, 5 inserted rows on top
  });

  it("undo of the row edit, then a run on A: the recorded rows", async () => {
    await recordThenInsert();
    useApp.getState().undo();
    expect(sheetRange()).toBeUndefined();
    const sent = await run("d");
    expect(sent.x).toEqual(xs.slice(10, 40));
    expect(sum(sent.y)).toBeCloseTo(457.5, 9);
  });

  it("every recorded row deleted on A: the run on A refuses (rows moved), the run on another worksheet still reads its rows 11 to 40", async () => {
    await recordThenInsert();
    useApp.getState().deleteRows("d", xs.slice(15, 45));
    expect(sheetRange()).toEqual({ rows: [-1, -1] });
    const steps = transformSteps();
    const { log } = await executeSteps(steps, "d");
    expect(log[steps[0]!.id]).toMatchObject({ status: "failed", note: expect.stringMatching(/its rows moved since this result was saved/) });
    expect((await run("b")).x).toEqual(xs.slice(10, 40));
  });
});
