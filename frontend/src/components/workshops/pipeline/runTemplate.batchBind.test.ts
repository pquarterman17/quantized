// The Pipeline "Batch…" / folder run binds each file's columns BEFORE any step runs (the reported bug: the
// fit read a bare column index, so the noise column, a kilocounts column or a straight line were fitted
// with no flag). Through the real store; only the fit and report endpoints are mocked.

import { beforeEach, describe, expect, it, vi } from "vitest";

import { runTemplateOnDataset } from "./runTemplate";
import { fitModel, reportEmit } from "../../../lib/api";
import { makeStep } from "../../../lib/pipeline";
import { deriveExpectations } from "../../../lib/recipeExpect";
import { toTemplate } from "../../../lib/template";
import type { Dataset } from "../../../lib/types";
import { useApp } from "../../../store/useApp";

vi.mock("../../../store/toasts", () => ({ toast: vi.fn() }));
vi.mock("../../../lib/api", () => ({
  fitModel: vi.fn(),
  reportEmit: vi.fn(async () => ({ report: { title: "r" } })),
  applyCorrections: vi.fn(),
}));

const file = (id: string, x: [string, string], cols: [string, string][], rows: number[][]): Dataset => ({
  id,
  name: `${id}.csv`,
  data: { time: rows.map((_, i) => i), values: rows, labels: cols.map((c) => c[0]), units: cols.map((c) => c[1]), metadata: { x_column_name: x[0], x_column_unit: x[1] } },
});

const A = file("a", ["x", "mm"], [["signal", "cts"]], [[2], [40], [2]]);
const STEPS = [makeStep("fit", "Fit Gaussian", "", { model: "Gaussian", yKey: 0, xKey: null })];
const T = toTemplate("peak", STEPS, ["A", "mu", "sigma", "R2"], { expects: deriveExpectations(STEPS, A) });

beforeEach(() => {
  vi.mocked(fitModel).mockReset();
  vi.mocked(fitModel).mockImplementation(async (req: { y: number[] }) => ({ params: [req.y[1] ?? 0, 1, 1], R2: 0.99, exitFlag: 1, warnings: [] }) as never);
  useApp.setState({ datasets: [], folders: [], activeId: null, selectedIds: [], macroRecording: false, macroSteps: [], pipelineRunning: false, history: [], future: [] });
});

const add = (d: Dataset) => useApp.setState((s) => ({ datasets: [...s.datasets, d] }));

describe("runTemplateOnDataset binds columns first", () => {
  it("fits the NAMED column when another column sits in front of it", async () => {
    add(file("b", ["x", "mm"], [["noise", "cts"], ["signal", "cts"]], [[900, 5], [800, 25], [700, 5]]));
    const row = await runTemplateOnDataset(T, "b", "b.csv");
    expect(row.failed).toBeUndefined();
    expect(vi.mocked(fitModel).mock.calls[0]![0]).toMatchObject({ y: [5, 25, 5] });
    expect(row.values[0]).toBe(25);
    // The file itself is not reordered, and a fit-only recipe leaves no working copy behind.
    expect(useApp.getState().datasets.map((d) => d.id)).toEqual(["b"]);
    expect(useApp.getState().datasets[0]!.data.labels).toEqual(["noise", "signal"]);
    expect(vi.mocked(reportEmit).mock.calls[0]![0]).toMatchObject({ source_refs: [{ id: "b" }] });
  });

  it("refuses a unit mismatch and a missing column: failed row, NO fit, NO report", async () => {
    add(file("c", ["x", "cm"], [["signal", "kcts"]], [[1], [2], [1]]));
    add(file("d", ["T", "K"], [["R", "ohm"]], [[1], [2], [3]]));
    const c = await runTemplateOnDataset(T, "c", "c.csv");
    const d = await runTemplateOnDataset(T, "d", "d.csv");
    expect(c.failed).toContain("needs signal (cts); this file has signal (kcts)");
    expect(d.failed).toContain("needs signal (cts); this file has T (K), R (ohm)");
    expect(c.values.every(Number.isNaN)).toBe(true);
    expect(fitModel).not.toHaveBeenCalled();
    expect(reportEmit).not.toHaveBeenCalled();
  });

  it("position mode runs a renamed column and says so; units are still compared", async () => {
    add(file("e", ["T", "mm"], [["R", "cts"]], [[1], [7], [1]]));
    const row = await runTemplateOnDataset(T, "e", "e.csv", undefined, { matchBy: "position" });
    expect(row.failed).toBeUndefined();
    expect(row).toMatchObject({ matching: "position" });
    expect(row.notes?.[0]).toContain("“R” as “signal”");
  });

  it("a recipe with no recorded names runs by position and every row says so", async () => {
    add(file("f", ["x", ""], [["a", ""]], [[1], [7], [1]]));
    const bare = toTemplate("bare", STEPS, ["A", "mu", "sigma", "R2"]);
    const row = await runTemplateOnDataset(bare, "f", "f.csv");
    expect(row.notes).toEqual(["columns matched by position: this recipe has no recorded column names"]);
  });

  it("flags (not fails) a fit whose peak is outside the data, with its own words, keeping the numbers", async () => {
    add(file("g", ["x", "mm"], [["signal", "cts"]], [[1], [2], [3]]));
    const text = "The fitted peak centre (343) is outside the fitted range (0 to 2). The data do not contain this peak.";
    vi.mocked(fitModel).mockImplementation(async () => ({ params: [9, 343, 1], R2: 1, exitFlag: 1, warnings: [], peakRangeNotes: [{ code: "peak-centre-outside-range", peak: null, param: "μ", value: 343, lo: 0, hi: 2, text }] }) as never);
    const row = await runTemplateOnDataset(T, "g", "g.csv");
    expect(row.failed).toBeUndefined();
    expect(row.flagged).toContain("is outside the fitted range (0 to 2)");
    expect(row.flagged).not.toContain("did not converge");
    expect(row.values[1]).toBe(343);
  });

  it("a fit that did not converge is flagged with the fitter's own reason", async () => {
    add(file("h", ["x", "mm"], [["signal", "cts"]], [[1], [2], [3]]));
    vi.mocked(fitModel).mockImplementation(async () => ({ params: [9, 1, 1], R2: 0.2, exitFlag: 0, warnings: ["stalled"] }) as never);
    const row = await runTemplateOnDataset(T, "h", "h.csv");
    expect(row.failed).toBeUndefined();
    expect(row.flagged).toContain("the fit did not converge: stalled");
  });
});
