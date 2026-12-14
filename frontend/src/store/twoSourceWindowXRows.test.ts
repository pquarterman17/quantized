// A cross-worksheet (two-source) signal recipe holds ONE WINDOW PER SHEET (owner decision 2026-12-13); here the SECOND sheet's window is an X span or picked rows, not rows. Sheet A is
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


const PICKED = [30, 35, 40, 45, 49];

describe("an X window and picked rows on the second sheet: Create and recalculation", () => {
  it("an X window of B is read in B's own X, A stays whole, and the recipe records it", async () => {
    const id = (await createSignalWorksheetFromApp("a", recipe(undefined, { x: [30, 49] })))!;
    expect(x(secondSent())).toEqual(range(30, 49));
    expect(sum(secondSent().values.map((r) => r[0]))).toBe(10790);
    expect(x(firstSent())).toHaveLength(60);
    expect(outRecipe(id).secondarySource?.fitRange).toEqual({ x: [30, 49] });
    expect(outRecipe(id).fitRange).toBeUndefined();
  });

  it("picked rows of B are exactly the rows read, and the first sheet's picks are never applied to B", async () => {
    const id = (await createSignalWorksheetFromApp("a", recipe({ rowIds: [1, 2, 3, 4, 5] }, { rowIds: PICKED })))!;
    expect(x(secondSent())).toEqual(PICKED);
    expect(x(firstSent())).toEqual([1, 2, 3, 4, 5]);
    expect(outRecipe(id).secondarySource?.fitRange).toEqual({ rowIds: PICKED });
  });

  it("a window off B's data is refused BY NAME and nothing is sent", async () => {
    expect(await createSignalWorksheetFromApp("a", recipe(undefined, { x: [200, 300] }))).toBeNull();
    expect(useApp.getState().status).toMatch(/Second worksheet "b\.csv"/);
    expect(await createSignalWorksheetFromApp("a", recipe(undefined, { rowIds: [30, 31, 32, 99] }))).toBeNull();
    expect(useApp.getState().status).toMatch(/Second worksheet "b\.csv"/);
    expect(runSpectralWorkbench).not.toHaveBeenCalled();
  });
});

describe("picked rows follow B's row edits; an X span does not move", () => {
  it("rows inserted on B shift B's picks only; a recalculation reads the same DATA rows", async () => {
    const id = (await createSignalWorksheetFromApp("a", recipe({ rowIds: [1, 2, 3, 4, 5] }, { rowIds: PICKED })))!;
    useApp.getState().insertRows("b", 0, 5);
    expect(outRecipe(id).secondarySource?.fitRange).toEqual({ rowIds: PICKED.map((r) => r + 5) });
    expect(outRecipe(id).fitRange).toEqual({ rowIds: [1, 2, 3, 4, 5] });
    await recomputeDerivedSheet(useApp.getState, output(id));
    expect(x(secondSent())).toEqual(PICKED); // the same data rows, now rows 36..
  });

  it("an X window stays as recorded under a row edit of B", async () => {
    const id = (await createSignalWorksheetFromApp("a", recipe(undefined, { x: [30, 49] })))!;
    useApp.getState().insertRows("b", 0, 5);
    expect(outRecipe(id).secondarySource?.fitRange).toEqual({ x: [30, 49] });
  });

  it("every picked row of B deleted: the recalculation refuses by name and reads no other rows", async () => {
    const id = (await createSignalWorksheetFromApp("a", recipe(undefined, { rowIds: PICKED })))!;
    useApp.getState().deleteRows("b", PICKED);
    expect(outRecipe(id).secondarySource?.fitRange).toEqual({ rows: [-1, -1] });
    vi.mocked(runSpectralWorkbench).mockClear();
    await expect(recomputeDerivedSheet(useApp.getState, output(id))).rejects.toThrow(/Second worksheet "b\.csv".*its rows moved/);
    expect(runSpectralWorkbench).not.toHaveBeenCalled();
  });

  it("one undo restores the picks of the output and the step", async () => {
    const id = (await createSignalWorksheetFromApp("a", recipe(undefined, { rowIds: PICKED })))!;
    useApp.getState().insertRows("b", 0, 5);
    expect(stepParams().secondaryInput).toEqual({ id: "b", fitRange: { rowIds: PICKED.map((r) => r + 5) } });
    useApp.getState().undo();
    expect(outRecipe(id).secondarySource?.fitRange).toEqual({ rowIds: PICKED });
    expect(stepParams().secondaryInput).toBeUndefined();
  });
});

describe("the replay paths keep the second sheet's X window and picks", () => {
  it("Pipeline Studio after rows were inserted on B reads B's same data rows", async () => {
    await createSignalWorksheetFromApp("a", recipe(undefined, { rowIds: PICKED }));
    useApp.getState().insertRows("b", 0, 5);
    expect(stepParams().recipe.secondarySource.fitRange).toEqual({ rowIds: PICKED });
    const steps = useApp.getState().macroSteps.filter((s) => s.kind === "transform");
    vi.mocked(runSpectralWorkbench).mockClear();
    const { log } = await executeSteps(steps, "a");
    expect(log[steps[0]!.id]!.status).toBe("ok");
    expect(x(secondSent())).toEqual(PICKED);
  });

  it("Repeat last action on another second sheet keeps the X window, refuses by name when that sheet has none of it", async () => {
    await createSignalWorksheetFromApp("a", recipe(undefined, { x: [30, 49] }));
    const params = transformParamsOf(stepOf().params) as ReturnType<typeof transformParamsOf> & { recipe: SignalAnalysisRecipe };
    const long = sheet("l", "long.csv", 90, 800);
    const short = sheet("s", "short.csv", 20, 700);
    useApp.setState({ datasets: [...useApp.getState().datasets, long, short] });
    vi.mocked(runSpectralWorkbench).mockClear();
    await runTransform(useApp.getState, withInputs(params, [{ id: "l", name: "long.csv" }]), "a", undefined, undefined, undefined, true);
    expect(x(secondSent())).toEqual(range(30, 49));
    vi.mocked(runSpectralWorkbench).mockClear();
    await expect(runTransform(useApp.getState, withInputs(params, [{ id: "s", name: "short.csv" }]), "a", undefined, undefined, undefined, true)).rejects.toThrow(/Second worksheet "short\.csv"/);
    expect(runSpectralWorkbench).not.toHaveBeenCalled();
  });

  it("the exported script and a macro carry the window literal, and parsing it back keeps it", async () => {
    await createSignalWorksheetFromApp("a", recipe(undefined, { x: [30, 49] }));
    const params = transformParamsOf(stepOf().params);
    const text = signalTransformStepText(params as never);
    expect(text.code).toContain("fitRange: { x: [30, 49] }");
    expect(macroToScript([{ id: "m", label: text.label, code: text.code }])).toContain(lit({ x: [30, 49] }));
    const back = sanitizeSignalAnalysisRecipe((params as { recipe: unknown }).recipe) as unknown as { secondarySource: { fitRange: unknown } };
    expect(back.secondarySource.fitRange).toEqual({ x: [30, 49] });
  });

  it("a .dwk round trip keeps the picks and their moved copy", async () => {
    const id = (await createSignalWorksheetFromApp("a", recipe(undefined, { rowIds: PICKED })))!;
    useApp.getState().insertRows("b", 0, 5);
    const back = parseWorkspace(serializeWorkspace(useApp.getState() as never));
    expect((back.datasets.find((d) => d.id === id)!.analysisRecipe as { secondarySource?: { fitRange?: unknown } }).secondarySource?.fitRange).toEqual({ rowIds: PICKED.map((r) => r + 5) });
    expect((back.macroSteps.find((s) => s.kind === "transform")!.params as unknown as { secondaryInput?: unknown }).secondaryInput).toEqual({ id: "b", fitRange: { rowIds: PICKED.map((r) => r + 5) } });
  });
});
