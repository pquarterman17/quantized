// A cross-worksheet (two-source) signal recipe holds ONE ROW WINDOW PER SHEET (owner decision 2026-12-13). Sheet A is
// y = 100 + x over 60 rows, sheet B is y = 500 + x over 80 rows, x = row, so what a run read shows in the values the
// backend is sent: A rows 11 to 20 are x 10..19 (sum 1145), B rows 31 to 50 are x 30..49 (sum 10790; numpy:
// np.sum(100 + np.arange(10, 20)) and np.sum(500 + np.arange(30, 50))). Every replay path goes through its real entry:
// Create (createSignalWorksheetFromApp), a recalculation (recomputeDerivedSheet), Pipeline Studio (executeSteps), Repeat
// last action (repeatableTransform's runner), a macro / exported script (the recorded `code`) and the row actions.
import { beforeEach, describe, expect, it, vi } from "vitest";

import { executeSteps } from "../components/workshops/pipeline/executeSteps";
import { lit, macroToScript } from "../lib/macro";
import { withInputs } from "../lib/repeatTransform";
import { sanitizeSignalAnalysisRecipe, type SignalAnalysisRecipe } from "../lib/signalRecipe";
import { signalTransformStepText } from "../lib/signalTransform";
import { runTransform, transformParamsOf } from "../lib/transformRun";
import type { DataStruct, Dataset } from "../lib/types";
import { parseWorkspace, serializeWorkspace } from "../lib/workspace";
import { recomputeDerivedSheet } from "./derivedWorksheets";
import { createSignalWorksheetFromApp } from "./signalWorksheetCommand";
import { useApp } from "./useApp";

vi.mock("../lib/api/spectralWorkbench", () => ({ runSpectralWorkbench: vi.fn() }));
import { runSpectralWorkbench } from "../lib/api/spectralWorkbench";

const sheet = (id: string, name: string, n: number, base: number): Dataset => {
  const xs = Array.from({ length: n }, (_, i) => i);
  return { id, name, data: { time: xs, values: xs.map((x) => [base + x]), labels: ["v"], units: ["V"], metadata: { xUnit: "s" } } };
};
const sum = (v: number[]) => v.reduce((a, b) => a + b, 0);
const firstSent = () => vi.mocked(runSpectralWorkbench).mock.calls.at(-1)![0] as DataStruct;
const secondSent = () => vi.mocked(runSpectralWorkbench).mock.calls.at(-1)![4] as DataStruct;
const x = (d: DataStruct) => d.time;
const range = (a: number, b: number) => Array.from({ length: b - a + 1 }, (_, i) => a + i);

const recipe = (first?: unknown, second?: unknown, extra: Record<string, unknown> = {}): SignalAnalysisRecipe => sanitizeSignalAnalysisRecipe({
  kind: "spectral", version: 1, operation: "correlation", channels: [{ index: 0, label: "v", unit: "V" }], xUnit: "s",
  resample: false, outputType: "magnitude", sided: "one", window: "none", detrend: "mean", zeroPad: 0, segmentLen: 0, overlap: 0.5,
  filterType: "lowpass", cutoff: [1], order: 4, correlationDemean: true,
  secondarySource: { datasetId: "b", datasetName: "b.csv", xUnit: "s", channel: { index: 0, label: "v", unit: "V" }, ...(second ? { fitRange: second } : {}) },
  ...(first ? { fitRange: first } : {}), ...extra,
})!;
const output = (id: string) => useApp.getState().datasets.find((d) => d.id === id)!;
const stepOf = () => useApp.getState().macroSteps.find((s) => s.kind === "transform")!;
const stepParams = () => stepOf().params as { recipe: { fitRange?: unknown; secondarySource: { fitRange?: unknown } }; input: { fitRange?: unknown }; secondaryInput?: { id: string; fitRange: unknown } };
const outRecipe = (id: string) => output(id).analysisRecipe as { fitRange?: unknown; secondarySource?: { fitRange?: unknown } };

beforeEach(() => {
  vi.mocked(runSpectralWorkbench).mockReset().mockImplementation((async () => ({ time: [0, 1], values: [[1], [2]], labels: ["corr"], units: [""], metadata: {} })) as never);
  localStorage.clear();
  useApp.setState({
    datasets: [sheet("a", "a.csv", 60, 100), sheet("b", "b.csv", 80, 500)], activeId: "a", selectedIds: ["a"], xKey: null, yKeys: [0],
    namedRanges: [], plotWindows: [], analysisResults: [], history: [], future: [], status: "", staleDatasets: [], macroSteps: [],
    macroRecording: true, recalcMode: "manual",
  });
});

describe("Create reads each worksheet through ITS OWN window", () => {
  it("rows 11-20 of A and rows 31-50 of B reach the backend, and nothing of the other sheet's window", async () => {
    const id = (await createSignalWorksheetFromApp("a", recipe({ rows: [10, 19] }, { rows: [30, 49] })))!;
    expect(id).toBeTruthy();
    expect(x(firstSent())).toEqual(range(10, 19));
    expect(sum(firstSent().values.map((r) => r[0]))).toBe(1145);
    expect(x(secondSent())).toEqual(range(30, 49));
    expect(sum(secondSent().values.map((r) => r[0]))).toBe(10790);
    expect(outRecipe(id).fitRange).toEqual({ rows: [10, 19] });
    expect(outRecipe(id).secondarySource?.fitRange).toEqual({ rows: [30, 49] });
  });

  it("a window on the second sheet only leaves the first sheet whole; a window on the first only leaves the second whole", async () => {
    await createSignalWorksheetFromApp("a", recipe(undefined, { rows: [30, 49] }));
    expect(x(firstSent())).toHaveLength(60);
    expect(x(secondSent())).toEqual(range(30, 49));
    await createSignalWorksheetFromApp("a", recipe({ rows: [10, 19] }, undefined), undefined, false);
    expect(x(firstSent())).toEqual(range(10, 19));
    expect(x(secondSent())).toHaveLength(80); // the first sheet's window is never read on B
  });

  it("a window past the end of a sheet is refused BY NAME and nothing is sent (never clamped, never the whole sheet)", async () => {
    const second = await createSignalWorksheetFromApp("a", recipe(undefined, { rows: [70, 99] }));
    expect(second).toBeNull();
    expect(useApp.getState().status).toMatch(/Second worksheet "b\.csv"/);
    expect(runSpectralWorkbench).not.toHaveBeenCalled();
    const first = await createSignalWorksheetFromApp("a", recipe({ rows: [50, 79] }, undefined));
    expect(first).toBeNull();
    expect(useApp.getState().status).toMatch(/First worksheet "a\.csv"/);
    expect(runSpectralWorkbench).not.toHaveBeenCalled();
  });
});

describe("each window follows its own sheet's row edits", () => {
  it("rows inserted on B move B's window only; a recalculation then reads the same DATA rows of B", async () => {
    const id = (await createSignalWorksheetFromApp("a", recipe({ rows: [10, 19] }, { rows: [30, 49] })))!;
    useApp.getState().insertRows("b", 0, 5);
    expect(outRecipe(id).secondarySource?.fitRange).toEqual({ rows: [35, 54] });
    expect(outRecipe(id).fitRange).toEqual({ rows: [10, 19] }); // A was not edited
    await recomputeDerivedSheet(useApp.getState, output(id));
    expect(x(firstSent())).toEqual(range(10, 19));
    expect(sum(secondSent().values.map((r) => r[0]))).toBe(10790); // B rows 36-55 are the same data x 30..49
  });

  it("rows deleted on A move A's window only", async () => {
    const id = (await createSignalWorksheetFromApp("a", recipe({ rows: [10, 19] }, { rows: [30, 49] })))!;
    useApp.getState().deleteRows("a", [0, 1, 2]);
    expect(outRecipe(id).fitRange).toEqual({ rows: [7, 16] });
    expect(outRecipe(id).secondarySource?.fitRange).toEqual({ rows: [30, 49] });
    await recomputeDerivedSheet(useApp.getState, output(id));
    expect(sum(firstSent().values.map((r) => r[0]))).toBe(1145); // the same data rows 10..19
    expect(x(secondSent())).toEqual(range(30, 49));
  });

  it("every row of B's window deleted: the recalculation refuses by name and reads no other rows", async () => {
    const id = (await createSignalWorksheetFromApp("a", recipe(undefined, { rows: [30, 49] })))!;
    useApp.getState().deleteRows("b", range(30, 49));
    expect(outRecipe(id).secondarySource?.fitRange).toEqual({ rows: [-1, -1] });
    vi.mocked(runSpectralWorkbench).mockClear();
    await expect(recomputeDerivedSheet(useApp.getState, output(id))).rejects.toThrow(/Second worksheet "b\.csv".*its rows moved/);
    expect(runSpectralWorkbench).not.toHaveBeenCalled();
  });

  it("one undo restores both the output's recipe and the step; redo moves them again", async () => {
    const id = (await createSignalWorksheetFromApp("a", recipe({ rows: [10, 19] }, { rows: [30, 49] })))!;
    useApp.getState().insertRows("b", 0, 5);
    expect(stepParams().secondaryInput).toEqual({ id: "b", fitRange: { rows: [35, 54] } });
    useApp.getState().undo();
    expect(outRecipe(id).secondarySource?.fitRange).toEqual({ rows: [30, 49] });
    expect(stepParams().secondaryInput).toBeUndefined();
    useApp.getState().redo();
    expect(outRecipe(id).secondarySource?.fitRange).toEqual({ rows: [35, 54] });
  });

  it("a .dwk round trip keeps both windows and the moved copy", async () => {
    const id = (await createSignalWorksheetFromApp("a", recipe({ rows: [10, 19] }, { rows: [30, 49] })))!;
    useApp.getState().insertRows("b", 0, 5);
    const back = parseWorkspace(serializeWorkspace(useApp.getState() as never));
    const r = back.datasets.find((d) => d.id === id)!.analysisRecipe as { fitRange?: unknown; secondarySource?: { fitRange?: unknown } };
    expect(r.fitRange).toEqual({ rows: [10, 19] });
    expect(r.secondarySource?.fitRange).toEqual({ rows: [35, 54] });
    const step = back.macroSteps.find((s) => s.kind === "transform")!.params as unknown as { secondaryInput?: unknown };
    expect(step.secondaryInput).toEqual({ id: "b", fitRange: { rows: [35, 54] } });
  });
});

describe("a recorded step replays through every path", () => {
  it("Pipeline Studio, after rows were inserted on B: the step reads B's same data rows; the recorded rows stay for other sheets", async () => {
    await createSignalWorksheetFromApp("a", recipe({ rows: [10, 19] }, { rows: [30, 49] }));
    useApp.getState().insertRows("b", 0, 5);
    expect(stepParams().recipe.secondarySource.fitRange).toEqual({ rows: [30, 49] }); // what scripts and templates read
    expect(stepParams().secondaryInput).toEqual({ id: "b", fitRange: { rows: [35, 54] } });
    const steps = useApp.getState().macroSteps.filter((s) => s.kind === "transform");
    vi.mocked(runSpectralWorkbench).mockClear();
    const { log } = await executeSteps(steps, "a");
    expect(log[steps[0]!.id]!.status).toBe("ok");
    expect(x(firstSent())).toEqual(range(10, 19));
    expect(sum(secondSent().values.map((r) => r[0]))).toBe(10790); // B's data rows 30..49, now rows 36-55
  });

  it("Pipeline Studio against a DIFFERENT second sheet reads the recorded rows of it, not the moved copy", async () => {
    await createSignalWorksheetFromApp("a", recipe(undefined, { rows: [30, 49] }));
    useApp.getState().insertRows("b", 0, 5);
    const other = sheet("c", "c.csv", 80, 900);
    useApp.setState({ datasets: [...useApp.getState().datasets, other] });
    const step = stepOf();
    const rec = (step.params as { recipe: { secondarySource: object } }).recipe;
    const retargeted = { ...step, params: { ...step.params, recipe: { ...rec, secondarySource: { ...rec.secondarySource, datasetId: "c", datasetName: "c.csv" } } } };
    vi.mocked(runSpectralWorkbench).mockClear();
    const { log } = await executeSteps([retargeted], "a");
    expect(log[retargeted.id]!.status).toBe("ok");
    expect(x(secondSent())).toEqual(range(30, 49)); // C had no edit: the recorded rows
  });

  it("Repeat last action on another pair keeps both windows, and refuses by name when the new second sheet is too short", async () => {
    await createSignalWorksheetFromApp("a", recipe({ rows: [10, 19] }, { rows: [30, 49] }));
    const params = transformParamsOf(stepOf().params) as ReturnType<typeof transformParamsOf> & { recipe: SignalAnalysisRecipe };
    const short = sheet("s", "short.csv", 40, 700);
    const long = sheet("l", "long.csv", 90, 800);
    useApp.setState({ datasets: [...useApp.getState().datasets, short, long] });
    const repeated = withInputs(params, [{ id: "l", name: "long.csv" }]) as typeof params;
    expect(repeated.recipe.kind === "spectral" && repeated.recipe.secondarySource?.fitRange).toEqual({ rows: [30, 49] });
    vi.mocked(runSpectralWorkbench).mockClear();
    await runTransform(useApp.getState, repeated, "a", undefined, undefined, undefined, true);
    expect(x(secondSent())).toEqual(range(30, 49));
    vi.mocked(runSpectralWorkbench).mockClear();
    const tooShort = withInputs(params, [{ id: "s", name: "short.csv" }]);
    await expect(runTransform(useApp.getState, tooShort, "a", undefined, undefined, undefined, true)).rejects.toThrow(/Second worksheet "short\.csv"/);
    expect(runSpectralWorkbench).not.toHaveBeenCalled();
  });

  it("the exported script and a macro carry both windows (the recorded `code`)", async () => {
    await createSignalWorksheetFromApp("a", recipe({ rows: [10, 19] }, { rows: [30, 49] }));
    const params = transformParamsOf(stepOf().params);
    const text = signalTransformStepText(params as never);
    expect(text.code).toContain(`fitRange: { rows: [10, 19] }`);
    expect(text.code).toContain(`fitRange: { rows: [30, 49] }`);
    expect(macroToScript([{ id: "m", label: text.label, code: text.code }])).toContain(lit({ rows: [30, 49] }));
    // The literal is the recipe the replay reads: parsing it back keeps both windows apart.
    const back = sanitizeSignalAnalysisRecipe((params as { recipe: unknown }).recipe) as unknown as { fitRange: unknown; secondarySource: { fitRange: unknown } };
    expect(back.fitRange).toEqual({ rows: [10, 19] });
    expect(back.secondarySource.fitRange).toEqual({ rows: [30, 49] });
  });
});
