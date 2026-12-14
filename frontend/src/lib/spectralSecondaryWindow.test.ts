// The per-sheet row window of a two-source (cross-correlation) recipe: what the sanitizer keeps and refuses, the pure
// helpers, and that a file holding a second-sheet window is gated (an older release drops it and correlates the whole sheet).
import { describe, expect, it } from "vitest";

import dwk034 from "./__fixtures__/workspace/v4-0.34.0.dwk.json";
import { makeStep } from "./pipelineStep";
import { secondaryRecipeInputData, sheetWindowLine, withSecondaryWindow } from "./spectralSecondaryWindow";
import { sanitizeSpectralRecipe, type SpectralAnalysisRecipe } from "./spectralWorkbench";
import type { Dataset } from "./types";
import { featuresV034WouldDrop, parseWorkspace, serializeWorkspace, WORKSPACE_VERSION_POST_049, type LoadedWorkspace } from "./workspace";

const base = {
  kind: "spectral", version: 1, operation: "correlation", channels: [{ index: 0, label: "R1", unit: "V" }], xUnit: "s", resample: false,
  outputType: "magnitude", sided: "one", window: "none", detrend: "mean", zeroPad: 0, segmentLen: 0, overlap: 0.5, filterType: "lowpass",
  cutoff: [1], order: 4, correlationDemean: true,
};
const second = (fitRange?: unknown) => ({ datasetId: "b", datasetName: "B", xUnit: "s", channel: { index: 0, label: "R2", unit: "V" }, ...(fitRange ? { fitRange } : {}) });
const recipe = (first?: unknown, sec?: unknown): SpectralAnalysisRecipe => sanitizeSpectralRecipe({ ...base, secondarySource: second(sec), ...(first ? { fitRange: first } : {}) })!;
const sheet = (n: number): Dataset => ({ id: "b", name: "B", data: { time: Array.from({ length: n }, (_, i) => i), values: Array.from({ length: n }, (_, i) => [i * 2]), labels: ["R2"], units: ["V"], metadata: {} } });

describe("the recipe holds one window per sheet", () => {
  it("keeps both, apart; one sheet's window never lands on the other", () => {
    const r = recipe({ rows: [1, 4] }, { rows: [10, 19] });
    expect(r.fitRange).toEqual({ rows: [1, 4] });
    expect(r.secondarySource?.fitRange).toEqual({ rows: [10, 19] });
    expect(recipe(undefined, { x: [1, 2] }).fitRange).toBeUndefined();
    expect(recipe({ rows: [1, 4] }).secondarySource?.fitRange).toBeUndefined();
  });

  it("a malformed window on either sheet rejects the recipe: never read as the whole sheet", () => {
    for (const bad of [{ rows: [5, 2] }, { rows: [1.5, 3] }, { x: [3, 3] }, { foo: 1 }, "rows", [1, 2]]) {
      expect(sanitizeSpectralRecipe({ ...base, secondarySource: second(bad) }), JSON.stringify(bad)).toBeUndefined();
      expect(sanitizeSpectralRecipe({ ...base, secondarySource: second(), fitRange: bad }), JSON.stringify(bad)).toBeUndefined();
    }
  });

  it("withSecondaryWindow sets and clears the second sheet's window; a one-source recipe is untouched", () => {
    const r = recipe();
    expect(withSecondaryWindow(r, { rows: [0, 3] }).secondarySource?.fitRange).toEqual({ rows: [0, 3] });
    expect(withSecondaryWindow(withSecondaryWindow(r, { rows: [0, 3] }), undefined).secondarySource).not.toHaveProperty("fitRange");
    const one = sanitizeSpectralRecipe({ ...base, channels: [{ index: 0, label: "R1" }, { index: 1, label: "R2" }] })!;
    expect(withSecondaryWindow(one, { rows: [0, 3] })).toBe(one);
  });
});

describe("the rows read from the second sheet", () => {
  it("its own window, as rows of THAT sheet (numpy: np.arange(10, 20) * 2)", () => {
    const d = secondaryRecipeInputData(recipe({ rows: [0, 2] }, { rows: [10, 19] }), sheet(40));
    expect(d.time).toEqual(Array.from({ length: 10 }, (_, i) => 10 + i));
    expect(d.values.map((r) => r[0])).toEqual(Array.from({ length: 10 }, (_, i) => (10 + i) * 2));
  });

  it("no window of its own: the whole sheet, even when the first sheet has one", () => {
    expect(secondaryRecipeInputData(recipe({ rows: [0, 2] }), sheet(40)).time).toHaveLength(40);
  });

  it("a window past the sheet's end is refused naming the sheet, never clamped", () => {
    expect(() => secondaryRecipeInputData(recipe(undefined, { rows: [30, 49] }), sheet(40))).toThrow(/^Second worksheet "B": /);
  });

  it("a window with fewer than the transform's minimum points is refused", () => {
    expect(() => secondaryRecipeInputData(recipe(undefined, { rows: [3, 4] }), sheet(40))).toThrow(/Second worksheet "B".*fewer than the 4/);
  });
});

describe("the status line names each sheet and the rows it reads", () => {
  it("says the window in 1-based rows, or the whole sheet", () => {
    expect(sheetWindowLine("First worksheet A", { rows: [10, 39] }, 200, 30)).toBe("First worksheet A: rows 11 – 40 · 30 of 200 rows read");
    expect(sheetWindowLine("Second worksheet B", undefined, 80, 80)).toBe("Second worksheet B: whole sheet · 80 of 80 rows read");
    expect(sheetWindowLine("Second worksheet B", { x: [1, 2] }, 80, 7)).toContain("X 1 – 2");
  });
});

describe("the second sheet's window is an X span or picked rows too", () => {
  it("the sanitizer keeps an X span and picked rows of the second sheet, apart from the first sheet's", () => {
    const r = recipe({ rows: [1, 4] }, { x: [2, 9], rowIds: [9, 3, 5] });
    expect(r.secondarySource?.fitRange).toEqual({ x: [2, 9], rowIds: [3, 5, 9] });
    expect(r.fitRange).toEqual({ rows: [1, 4] });
  });
  it("the rows read: X in the second sheet's own X, picked rows, both together; a pick off the sheet is refused by name", () => {
    expect(secondaryRecipeInputData(recipe(undefined, { x: [10, 14] }), sheet(40)).time).toEqual([10, 11, 12, 13, 14]);
    expect(secondaryRecipeInputData(recipe(undefined, { rowIds: [2, 6, 7, 20] }), sheet(40)).time).toEqual([2, 6, 7, 20]);
    expect(secondaryRecipeInputData(recipe(undefined, { x: [5, 30], rowIds: [2, 6, 7, 8, 9, 39] }), sheet(40)).time).toEqual([6, 7, 8, 9]);
    expect(() => secondaryRecipeInputData(recipe(undefined, { rowIds: [2, 6, 7, 60] }), sheet(40))).toThrow(/^Second worksheet "B": .*picks row 61, which is not on this worksheet/);
  });
  it("the status line says an X span with the sheet's unit and the picked rows", () => {
    expect(sheetWindowLine("Second worksheet B", { x: [1, 2] }, 80, 7, "eV")).toBe("Second worksheet B: X 1 – 2 eV · 7 of 80 rows read");
    expect(sheetWindowLine("Second worksheet B", { rowIds: [1, 2, 3] }, 80, 3)).toBe("Second worksheet B: 3 picked rows · 3 of 80 rows read");
    expect(sheetWindowLine("Second worksheet B", { x: [1, 2], rowIds: [1] }, 80, 1)).toBe("Second worksheet B: X 1 – 2 · 1 picked row · 1 of 80 rows read");
  });
  it("is the same gated key as the rows window: no new persisted key, so an X span or picks fall under the v12 gate", () => {
    for (const w of [{ x: [1, 9] }, { rowIds: [1, 2, 3] }, { x: [1, 9], rowIds: [2, 3] }]) {
      const ws = parseWorkspace(JSON.stringify(dwk034), { width: 1600, height: 900 });
      Object.assign(ws.datasets.find((d) => d.id === "c")!, { derivedFrom: { datasetId: "a", pipeline: "signal" }, analysisRecipe: recipe(undefined, w) });
      const text = serializeWorkspace(ws);
      expect(featuresV034WouldDrop(JSON.parse(text))).toContain("SpectralSecondary.fitRange");
      expect((JSON.parse(text) as { version: number }).version).toBe(WORKSPACE_VERSION_POST_049);
    }
  });
});

describe("a file holding a second-sheet window is gated (v12), wherever the recipe sits", () => {
  const load = (): LoadedWorkspace => parseWorkspace(JSON.stringify(dwk034), { width: 1600, height: 900 });
  const version = (text: string): number => (JSON.parse(text) as { version: number }).version;

  it("a linked output's recipe: v12 and the feature named; the same recipe without the window keeps its rung", () => {
    for (const [r, gated] of [[recipe(undefined, { rows: [1, 9] }), true], [recipe({ rows: [1, 9] }), false], [recipe(), false]] as const) {
      const ws = load();
      Object.assign(ws.datasets.find((d) => d.id === "c")!, { derivedFrom: { datasetId: "a", pipeline: "signal" }, analysisRecipe: r });
      const text = serializeWorkspace(ws);
      expect(featuresV034WouldDrop(JSON.parse(text)).includes("SpectralSecondary.fitRange")).toBe(gated);
      expect(version(text) === WORKSPACE_VERSION_POST_049).toBe(gated); // a first-sheet window alone is the older v9 gate
    }
  });

  it("a Pipeline step and a saved transformation recipe are found by shape; a primary-only window is not the second feature", () => {
    const ws = load();
    ws.macroSteps = [makeStep("transform", "Correlate", "", { op: "signal", recipe: recipe(undefined, { rows: [1, 9] }) })];
    expect(featuresV034WouldDrop(JSON.parse(serializeWorkspace(ws)))).toContain("SpectralSecondary.fitRange");
    const doc = { analysisTemplates: [{ steps: [{ params: { op: "signal", recipe: recipe(undefined, { rows: [1, 9] }) } }] }] };
    expect(featuresV034WouldDrop(doc)).toContain("SpectralSecondary.fitRange");
    expect(featuresV034WouldDrop({ pipeline: [{ params: { recipe: recipe({ rows: [1, 9] }) } }] })).not.toContain("SpectralSecondary.fitRange");
  });

  it("a v12 round trip keeps the window", () => {
    const ws = load();
    Object.assign(ws.datasets.find((d) => d.id === "c")!, { derivedFrom: { datasetId: "a", pipeline: "signal" }, analysisRecipe: recipe({ rows: [1, 4] }, { rows: [10, 19] }) });
    const text = serializeWorkspace(ws);
    expect(version(text)).toBe(WORKSPACE_VERSION_POST_049);
    const back = parseWorkspace(text, { width: 1600, height: 900 }).datasets.find((d) => d.id === "c")!.analysisRecipe as SpectralAnalysisRecipe;
    expect(back.fitRange).toEqual({ rows: [1, 4] });
    expect(back.secondarySource?.fitRange).toEqual({ rows: [10, 19] });
  });
});
