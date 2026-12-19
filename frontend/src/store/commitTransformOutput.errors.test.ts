// Resample and Dataset math do not carry a source's error column as a drawn error bar (an interpolated or
// combined sigma is not the error of the new point); the identity grid is exact. The status line says so.
import { beforeEach, describe, expect, it, vi } from "vitest";

import { errorsNotCarriedNote } from "../lib/derivedErrorCarry";
import { resampleDataset } from "../lib/api/resample";
import { transformErrorRule } from "../lib/transformErrorRule";
import { figureSeedErrorBindings } from "../lib/errorRoles";
import type { Dataset } from "../lib/types";
import { commitTransformOutput } from "./commitTransformOutput";
import { useApp } from "./useApp";

const { algebra } = vi.hoisted(() => ({ algebra: vi.fn() }));
vi.mock("../lib/api/datasetAlgebra", () => ({ datasetAlgebra: algebra }));
vi.mock("../lib/api/resample", () => ({ resampleDataset: vi.fn() }));

const T = [0, 1, 2, 3];
const sheet = (id: string, withErr: boolean): Dataset => ({
  id, name: `${id}.dat`,
  data: {
    time: T, values: T.map((t) => (withErr ? [t, 0.1 * (t + 1)] : [t])),
    labels: withErr ? ["A", "A err"] : ["A"], units: withErr ? ["V", "V"] : ["V"], metadata: {},
  },
  ...(withErr ? { errorRoles: [{ channel: 1, target: 0, axis: "y" as const, side: "both" as const }] } : {}),
});
const ALGEBRA = { op: "algebra" as const, operation: "A+B", interp: "linear", with: { id: "b", name: "b.dat" } };
const resample = { op: "resample" as const, mode: "n_points" as const, nPoints: 3, method: "linear" as const, outOfRange: "nan" as const, sortUnsorted: false };
const outputs = () => useApp.getState().datasets.filter((d) => !["a", "b"].includes(d.id));
const wire = (time: number[]) => ({
  dataset: { time, values: time.map((t) => [t, 0.1 * (t + 1)]), labels: ["A", "A err"], units: ["V", "V"], metadata: {} },
  warnings: [], source_range: [0, 3], rows_in: 4, rows_out: time.length,
});

beforeEach(() => {
  vi.clearAllMocks();
  algebra.mockResolvedValue({ time: T, values: T.map((t) => [t]), labels: ["A+B"], units: ["V"], metadata: {} });
  useApp.setState({
    datasets: [sheet("a", true), sheet("b", false)], activeId: "a", selectedIds: ["a"], macroRecording: false, macroSteps: [],
    analysisResults: [], history: [], future: [], staleDatasets: [], recalcMode: "manual", status: "",
  });
});

describe("what a transform does with the source's error column", () => {
  it("Resample onto a new grid: the error column stays as data but is no longer an error bar, and the status says so", async () => {
    vi.mocked(resampleDataset).mockResolvedValue(wire([0, 1.5, 3]) as never);
    await commitTransformOutput(useApp.getState, resample, "a");
    const out = outputs()[0];
    expect(out.data.labels).toEqual(["A", "A err"]);
    expect(out.errorRoles).toEqual([]);
    expect(figureSeedErrorBindings(out)).toEqual([]);
    expect(useApp.getState().status).toMatch(/error column not carried \("A err"\): interpolated onto a new X/);
  });

  it("Resample onto the identical grid is exact: nothing is switched off, nothing is said", async () => {
    vi.mocked(resampleDataset).mockResolvedValue(wire(T) as never);
    await commitTransformOutput(useApp.getState, resample, "a");
    expect(outputs()[0].errorRoles).toBeUndefined();
    expect(useApp.getState().status).not.toMatch(/not carried/);
  });

  it("Dataset math says the error is not propagated", async () => {
    await commitTransformOutput(useApp.getState, ALGEBRA, "a");
    expect(outputs()[0].data.labels).toEqual(["A+B"]);
    expect(useApp.getState().status).toMatch(/error column not carried \("A err"\): the combined curve's error is not propagated/);
  });

  it("a source with no bound error is left alone", async () => {
    useApp.setState({ activeId: "b", datasets: [sheet("a", false), sheet("b", false)] });
    await commitTransformOutput(useApp.getState, ALGEBRA, "a");
    expect(useApp.getState().status).not.toMatch(/not carried/);
    expect(errorsNotCarriedNote(sheet("a", false), "x")).toBe("");
  });

  it("a Signal filter says its output holds no error column; average curves is left to its own SEM binding", () => {
    const a = sheet("a", true);
    expect(transformErrorRule("sigop", a, a.data).note).toMatch(/error column not carried \("A err"\): the filtered or reduced curve/);
    expect(transformErrorRule("average", a, a.data)).toEqual({ note: "" });
  });
});
