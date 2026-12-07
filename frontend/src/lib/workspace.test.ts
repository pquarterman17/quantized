import type { ErrorBinding } from "./errorRoles";
import { describe, expect, it } from "vitest";

import { signalAnalysisResult } from "./analysisResult";
import { statisticalTestAnalysisResult } from "./statisticalTestAnalysisResult";
import { DEFAULT_PARAMS, DEFAULT_SELECTION } from "./statsTests";
import { isCategoricalChannel, levelLabel } from "./categorical";
import { createFigureDocument } from "./figureDocument";
import { renameLevelIn } from "./levelRename";
import type { OriginFigureEntry } from "./originFigures";
import type { OriginFidelityEntry } from "./originFidelity";
import { createPageDocument } from "./pageDocumentActions";
import { serializePeakTable, type PeakTable } from "./peakTable";
import { peakTableFromFit, withPeakExcluded } from "./peakTableFit";
import { captureRecipe, type PlotRecipe } from "./plotRecipe";
import { emptySpec, type PlotSpec, type SavedPlotSpec } from "./plotspec";
import type { FrozenPlotBundle } from "./plotsnapshot";
import { defaultPlotView, type PlotWindow } from "./plotview";
import type { QuickPlotTemplate } from "./quickPlotTemplates";
import type { ReportEntry } from "./report";
import type { RoiDef } from "./roi";
import { DEFAULT_SPECTRAL_RECIPE } from "./spectralWorkbench";
import type { Dataset, OriginFigure } from "./types";
import type { WorkbookNode } from "./workbooks";
import { parseWorkspace, serializeWorkspace, WORKSPACE_FORMAT } from "./workspace";

function makeDataset(id: string, name: string): Dataset {
  return {
    id,
    name,
    data: {
      time: [0, 1, 2],
      values: [[10, 100], [20, 200], [30, 300]],
      labels: ["A", "B"],
      units: ["emu", "Oe"],
      metadata: { source: "test" },
    },
  };
}

// The dataset round-trip tests only care about the dataset payload; wrap/unwrap
// the v2 WorkspaceState shape so those assertions stay focused.
const ser = (datasets: Dataset[]) => serializeWorkspace({ datasets });
const parse = (text: string) => parseWorkspace(text).datasets;

function expectSpecialNumbers(cells: readonly (number | null)[]): void {
  expect(cells[0]).toBeNaN();
  expect(cells[1]).toBe(Infinity);
  expect(cells[2]).toBe(-Infinity);
  expect(Object.is(cells[3], -0)).toBe(true);
}

describe("serializeWorkspace / parseWorkspace round-trip", () => {
  it("restores datasets identically", () => {
    const datasets = [makeDataset("a", "first"), makeDataset("b", "second")];
    const restored = parse(ser(datasets));
    expect(restored).toHaveLength(2);
    expect(restored[0].id).toBe("a");
    expect(restored[0].name).toBe("first");
    expect(restored[0].data).toEqual(datasets[0].data);
    expect(restored[1].data).toEqual(datasets[1].data);
  });

  it("preserves a statistical result's tables and exact question", () => {
    const dataset = makeDataset("stats", "measurements.csv");
    const result = statisticalTestAnalysisResult(
      "analysis-stats", dataset, "anderson", { ...DEFAULT_SELECTION, x: 0 }, DEFAULT_PARAMS, ["A"],
      { sentence: "No evidence A departs from normal.", tables: [{ columns: ["statistic", "value"], rows: [["A²", 0.3]] }] },
      "2026-10-10T00:00:00Z",
    );
    const restored = parseWorkspace(serializeWorkspace({ datasets: [dataset], analysisResults: [result] }));
    expect(restored.analysisResults).toEqual([result]);
  });

  it("preserves raw, corrections, and bgRef when present", () => {
    const ds = makeDataset("a", "corrected");
    ds.raw = makeDataset("a", "raw").data;
    ds.corrections = { xOff: 1.5, smoothEnabled: true, smoothWindow: 5 };
    ds.bgRef = { datasetId: "b", interp: "pchip" };
    const [restored] = parse(ser([ds]));
    expect(restored.raw).toEqual(ds.raw);
    expect(restored.corrections).toEqual(ds.corrections);
    expect(restored.bgRef).toEqual(ds.bgRef);
  });

  it("omits optional fields that were absent", () => {
    const [restored] = parse(ser([makeDataset("a", "bare")]));
    expect(restored.raw).toBeUndefined();
    expect(restored.corrections).toBeUndefined();
    expect(restored.bgRef).toBeUndefined();
    expect(restored.notes).toBeUndefined();
  });

  it("preserves the full fit-spec recipe + snapshot (audit P1 #3)", () => {
    const ds = makeDataset("a", "fit");
    ds.fitSpec = { model: "Linear", xKey: 0, yKey: 1, params: [2, 0.5], exitFlag: 1 };
    expect(parse(ser([ds]))[0].fitSpec).toEqual({
      model: "Linear",
      xKey: 0,
      yKey: 1,
      params: [2, 0.5],
      exitFlag: 1,
    });
    // A legacy v1 {model} spec still round-trips untouched.
    const legacy = makeDataset("b", "legacy");
    legacy.fitSpec = { model: "Gauss" };
    expect(parse(ser([legacy]))[0].fitSpec).toEqual({ model: "Gauss" });
  });

  it("preserves the fit weighting provenance (Sol audit) and rejects a bad mode", () => {
    const ds = makeDataset("a", "wfit");
    ds.fitSpec = { model: "Linear", yKey: 1, weight: { mode: "yerr", errKey: 2 } };
    expect(parse(ser([ds]))[0].fitSpec?.weight).toEqual({ mode: "yerr", errKey: 2 });
    // A `poisson` weight needs no errKey; it round-trips without one.
    ds.fitSpec = { model: "Linear", weight: { mode: "poisson" } };
    expect(parse(ser([ds]))[0].fitSpec?.weight).toEqual({ mode: "poisson" });
    // A garbage mode is dropped (defensive load), leaving the rest intact.
    const bad = { ...ds, fitSpec: { model: "Linear", weight: { mode: "junk" } } } as unknown as Dataset;
    const loaded = parseWorkspace(ser([bad])).datasets[0];
    expect(loaded.fitSpec).toEqual({ model: "Linear" });
  });

  it("preserves dataset tags (and drops an empty tag list)", () => {
    const ds = makeDataset("a", "tagged");
    ds.tags = ["MvsH", "sample-A"];
    const [restored] = parse(ser([ds]));
    expect(restored.tags).toEqual(["MvsH", "sample-A"]);
    const bare = makeDataset("b", "bare");
    bare.tags = [];
    expect(parse(ser([bare]))[0].tags).toBeUndefined();
  });

  it("preserves a dataset group (and omits a blank one)", () => {
    const ds = makeDataset("a", "grouped");
    ds.group = "Cooldown 1";
    expect(parse(ser([ds]))[0].group).toBe("Cooldown 1");
    const bare = makeDataset("b", "bare");
    bare.group = "   ";
    expect(parse(ser([bare]))[0].group).toBeUndefined();
  });

  it("preserves folderId + order when the folder exists (and omits absent ones)", () => {
    const ds = { ...makeDataset("a", "in-folder"), folderId: "f1", order: 3 };
    const ws = parseWorkspace(
      serializeWorkspace({
        datasets: [ds],
        folders: [{ id: "f1", name: "F", parentId: null, order: 0 }],
      }),
    );
    expect(ws.datasets[0].folderId).toBe("f1");
    expect(ws.datasets[0].order).toBe(3);
    const [bare] = parse(ser([makeDataset("b", "root")]));
    expect(bare.folderId).toBeUndefined();
    expect(bare.order).toBeUndefined();
  });

  it("preserves dataset notes", () => {
    const ds = makeDataset("a", "noted");
    ds.notes = "5 K M-vs-H, second cooldown";
    const [restored] = parse(ser([ds]));
    expect(restored.notes).toBe(ds.notes);
  });

  it("preserves per-dataset column roles (filtering invalid entries)", () => {
    const ds = makeDataset("a", "roled");
    ds.channelRoles = { 0: "ignore", 1: "label" };
    const [restored] = parse(ser([ds]));
    expect(restored.channelRoles).toEqual({ 0: "ignore", 1: "label" });
    const doc = JSON.parse(ser([ds]));
    doc.datasets[0].channelRoles = { 0: "ignore", 2: "bogus" };
    expect(parse(JSON.stringify(doc))[0].channelRoles).toEqual({ 0: "ignore" });
  });

  it("preserves computed-column formulas (and drops malformed entries)", () => {
    const ds = makeDataset("a", "computed");
    ds.formulas = [{ name: "S", expr: "A + B" }];
    const [restored] = parse(ser([ds]));
    expect(restored.formulas).toEqual([{ name: "S", expr: "A + B" }]);
    const doc = JSON.parse(ser([ds]));
    doc.datasets[0].formulas = [{ name: "ok", expr: "A" }, { name: 5 }];
    expect(parse(JSON.stringify(doc))[0].formulas).toEqual([{ name: "ok", expr: "A" }]);
  });

  it("preserves excluded rows (#50) and clamps out-of-range indices on load", () => {
    const ds = makeDataset("a", "with-exclusions");
    ds.excludedRows = [0, 2];
    const [restored] = parse(ser([ds]));
    expect(restored.excludedRows).toEqual([0, 2]);
    const bare = makeDataset("b", "bare");
    bare.excludedRows = [];
    expect(parse(ser([bare]))[0].excludedRows).toBeUndefined();
    const doc = JSON.parse(ser([ds]));
    doc.datasets[0].excludedRows = [1, 99, -1];
    expect(parse(JSON.stringify(doc))[0].excludedRows).toEqual([1]);
  });

  it("preserves a data filter (#53) and drops predicates with a bad column on load", () => {
    const ds = makeDataset("a", "filtered");
    ds.filter = [
      { col: 1, kind: "range", min: 100, max: 300 },
      { col: 0, kind: "set", values: [10, 30] },
    ];
    const [restored] = parse(ser([ds]));
    expect(restored.filter).toEqual(ds.filter);
    const doc = JSON.parse(ser([ds]));
    doc.datasets[0].filter = [{ col: 9, kind: "range", min: 1 }];
    expect(parse(JSON.stringify(doc))[0].filter).toBeUndefined();
  });

  it("writes the format tag and version", () => {
    const doc = JSON.parse(ser([makeDataset("a", "x")]));
    expect(doc.format).toBe(WORKSPACE_FORMAT);
    expect(doc.version).toBe(4); // v4 (LIBRARY_WORKBOOK_UX_PLAN PR A2): adds workbooks[]
    expect(typeof doc.savedAt).toBe("string");
  });
});

describe("durable analysis results", () => {
  function linkedSignalPair(): [Dataset, Dataset] {
    const source = makeDataset("source", "Trace");
    const output = makeDataset("output", "Trace (Smooth)");
    output.derivedFrom = { datasetId: source.id, pipeline: "Smooth" };
    output.analysisRecipe = {
      kind: "signal-correction",
      version: 1,
      operation: "Smooth",
      xUnit: "s",
      channels: [{ index: 0, label: "A", unit: "emu" }],
      params: { signalChannels: [0], smoothEnabled: true, smoothMethod: "moving", smoothWindow: 2 },
    };
    return [source, output];
  }

  it("round-trips a result envelope without duplicating the linked recipe", () => {
    const [source, output] = linkedSignalPair();
    const result = signalAnalysisResult("result-1", source, output, "2026-10-08T00:00:00Z")!;
    const loaded = parseWorkspace(serializeWorkspace({ datasets: [source, output], analysisResults: [result] }));
    // The save adds only the freshness fingerprint (lib/analysisResultFreshness.ts).
    expect(loaded.analysisResults).toEqual([{ ...result, sourceFingerprint: expect.any(String) }]);
    expect(loaded.staleDatasets).toEqual([]);
    // Only the C9 input record rides in `parameters`: the recipe is not copied into it.
    expect(Object.keys(loaded.analysisResults?.[0]?.parameters ?? {})).toEqual(["inputs"]);
    expect(loaded.datasets[1].analysisRecipe).toEqual(output.analysisRecipe);
  });

  it("migrates legacy linked signal worksheets only when the result collection is absent", () => {
    const [source, output] = linkedSignalPair();
    const legacy = JSON.parse(serializeWorkspace({ datasets: [source, output] }));
    delete legacy.analysisResults;
    expect(parseWorkspace(JSON.stringify(legacy)).analysisResults?.map((result) => result.id)).toEqual(["analysis-output"]);

    legacy.analysisResults = [];
    expect(parseWorkspace(JSON.stringify(legacy)).analysisResults).toEqual([]);
  });

  it("migrates peak tables into the catalog once and respects a later deletion", () => {
    const dataset = makeDataset("xrd", "film.xrdml");
    dataset.peakTable = {
      version: 1,
      peaks: [{
        id: "peak-1", center: 30, centerErr: null, fwhm: 0.2, fwhmErr: null,
        height: 100, heightErr: null, area: 20, bg: 2, eta: null,
        model: "Gaussian", status: "fitted", excluded: false,
      }],
      provenance: {
        datasetId: "xrd", datasetName: "film.xrdml", method: "simultaneous", model: "Gaussian",
        bgDegree: 0, linkMode: "None", constrain: false, bgCoeffs: [], R2: null, rmse: null,
        wavelengthA: null, xLabel: "2Theta", xUnit: "deg", fingerprint: null, fittedAt: "2026-10-08T00:00:00Z",
      },
    };
    const legacy = JSON.parse(serializeWorkspace({ datasets: [dataset], analysisResults: [] }));
    delete legacy.analysisResultCatalogVersion;
    expect(parseWorkspace(JSON.stringify(legacy)).analysisResults?.map((result) => result.id)).toEqual(["analysis-peaks-xrd"]);

    legacy.analysisResultCatalogVersion = 2;
    expect(parseWorkspace(JSON.stringify(legacy)).analysisResults).toEqual([]);
  });

  it("migrates saved curve fits into the catalog once and respects a v3 deletion", () => {
    const dataset = makeDataset("fit", "line.csv");
    dataset.fitSpec = { model: "Linear", xKey: 0, yKey: 1, params: [2, 1], fittedAt: "2026-10-09T00:00:00Z" };
    const saved = JSON.parse(serializeWorkspace({ datasets: [dataset], analysisResults: [] }));
    saved.analysisResultCatalogVersion = 2;
    expect(parseWorkspace(JSON.stringify(saved)).analysisResults?.map((result) => result.id)).toEqual(["analysis-fit-fit"]);

    saved.analysisResultCatalogVersion = 3;
    expect(parseWorkspace(JSON.stringify(saved)).analysisResults).toEqual([]);
  });

  it("migrates reflectivity fit history once and respects a v4 deletion", () => {
    const dataset = makeDataset("refl", "film.refl");
    dataset.reflFits = [{
      version: 1, id: "rfit-1", seq: 1, fittedAt: "2026-10-09T00:00:00Z",
      request: { parameters: [], settings: {}, channels: [{ datasetId: "refl", datasetName: "film.refl" }] },
      model: { layers: [{}, {}], radiation: "xray" },
      result: { parameters: [], free: [], success: true, warnings: [] },
    }];
    const saved = JSON.parse(serializeWorkspace({ datasets: [dataset], analysisResults: [] }));
    saved.analysisResultCatalogVersion = 3;
    expect(parseWorkspace(JSON.stringify(saved)).analysisResults?.map((result) => result.id)).toEqual(["analysis-refl-fit-refl-rfit-1"]);

    saved.analysisResultCatalogVersion = 4;
    expect(parseWorkspace(JSON.stringify(saved)).analysisResults).toEqual([]);
  });
});

// LIBRARY_WORKBOOK_UX_PLAN PR K (K2): deps/derivedFrom/formulaErrors round
// trip through the existing .dwk dataset path — no version bump.
describe("workspace PR K fields (deps/derivedFrom/formulaErrors)", () => {
  it("round-trips a formula's deps nested inside `formulas` (no explicit workspace.ts handling)", () => {
    const ds = makeDataset("a", "with-formula");
    ds.formulas = [{ name: "S", expr: "A + B", deps: ["A", "B"] }];
    const [restored] = parse(ser([ds]));
    expect(restored.formulas).toEqual([{ name: "S", expr: "A + B", deps: ["A", "B"] }]);
  });

  it("a legacy formula without `deps` round-trips as absent (degrades, not defaulted)", () => {
    const ds = makeDataset("a", "legacy-formula");
    ds.formulas = [{ name: "S", expr: "A + B" }];
    const [restored] = parse(ser([ds]));
    expect(restored.formulas).toEqual([{ name: "S", expr: "A + B" }]);
    expect(restored.formulas?.[0].deps).toBeUndefined();
  });

  it("round-trips derivedFrom (and omits it when absent)", () => {
    const ds = makeDataset("a", "sheet");
    ds.derivedFrom = { datasetId: "raw1", pipeline: "flatten + smooth" };
    const [restored] = parse(ser([ds]));
    expect(restored.derivedFrom).toEqual({ datasetId: "raw1", pipeline: "flatten + smooth" });
    const bare = makeDataset("b", "bare");
    expect(parse(ser([bare]))[0].derivedFrom).toBeUndefined();
  });

  it("degrades a malformed derivedFrom (missing pipeline) instead of throwing", () => {
    const bad = { ...makeDataset("a", "x"), derivedFrom: { datasetId: "raw1" } } as unknown as Dataset;
    expect(() => parseWorkspace(ser([bad]))).not.toThrow();
    expect(parseWorkspace(ser([bad])).datasets[0].derivedFrom).toBeUndefined();
  });

  it("round-trips a versioned spectral recipe and drops a malformed one", () => {
    const ds = makeDataset("a", "spectrum");
    ds.derivedFrom = { datasetId: "raw1", pipeline: "FFT · A" };
    ds.analysisRecipe = {
      ...DEFAULT_SPECTRAL_RECIPE,
      channels: [{ index: 0, label: "A" }],
      cutoff: [2],
    };
    expect(parse(ser([ds]))[0].analysisRecipe).toEqual(ds.analysisRecipe);

    const doc = JSON.parse(ser([ds]));
    doc.datasets[0].analysisRecipe.channels = [{ index: "zero", label: "A" }];
    expect(parse(JSON.stringify(doc))[0].analysisRecipe).toBeUndefined();

    const orphaned = JSON.parse(ser([ds]));
    orphaned.datasets[0].derivedFrom = { datasetId: "raw1" };
    expect(parse(JSON.stringify(orphaned))[0].analysisRecipe).toBeUndefined();
  });

  it("round-trips a linked correction recipe and drops one without its X-unit contract", () => {
    const ds = makeDataset("a", "detrended");
    ds.derivedFrom = { datasetId: "raw1", pipeline: "Detrend" };
    ds.analysisRecipe = {
      kind: "signal-correction",
      version: 1,
      operation: "Detrend",
      channels: [{ index: 0, label: "A", unit: "V" }],
      xUnit: "s",
      params: { signalChannels: [0], detrendOrder: 1 },
    };
    expect(parse(ser([ds]))[0].analysisRecipe).toEqual(ds.analysisRecipe);

    const malformed = JSON.parse(ser([ds]));
    delete malformed.datasets[0].analysisRecipe.xUnit;
    expect(parse(JSON.stringify(malformed))[0].analysisRecipe).toBeUndefined();
  });

  it("round-trips formulaErrors (and omits an empty map)", () => {
    const ds = makeDataset("a", "erroring");
    ds.formulaErrors = { bad: "unknown variable \"Z\"" };
    const [restored] = parse(ser([ds]));
    expect(restored.formulaErrors).toEqual({ bad: 'unknown variable "Z"' });
    const clean = { ...makeDataset("b", "clean"), formulaErrors: {} };
    expect(parse(ser([clean]))[0].formulaErrors).toBeUndefined();
  });
});

// LIBRARY_WORKBOOK_UX_PLAN "Derived-data integrity requirements" box:
// "Preserve formulas, pipeline parameters, units, exclusions, and provenance
// through project save/load and workbook copy/paste." This describe covers
// the save/load half — one dataset carrying all five payloads AT ONCE,
// round-tripped through the real serializeWorkspace/parseWorkspace pair (not
// five separate single-field fixtures, so a regression that clobbers one
// payload while "fixing" another can't hide behind isolated tests passing).
// The copy/paste half is workbookTransfer.test.ts's identically-named describe.
describe("derived-data integrity: all five payloads survive save/load together", () => {
  function makeFullDataset(): Dataset {
    const ds = makeDataset("src", "full");
    ds.data = {
      time: [0, 1, 2],
      values: [[10, 100], [20, 200], [30, 300]],
      labels: ["A", "B"],
      units: ["emu", "Oe"], // UNITS payload — base channel units
      metadata: { source: "test" },
    };
    // FORMULAS payload — a computed column, including its own unit override.
    ds.formulas = [{ name: "S", expr: "A + B", unit: "emu*Oe", deps: ["A", "B"] }];
    // PIPELINE PARAMETERS payload — the re-runnable correction recipe
    // (store/derivedWorksheets.ts: "`.corrections` IS its re-runnable
    // pipeline recipe").
    ds.corrections = { xOff: 1.5, bgSlope: 0.2, smoothEnabled: true, smoothWindow: 5 };
    // EXCLUSIONS payload — excluded rows + a non-destructive column filter.
    ds.excludedRows = [0, 2];
    ds.filter = [{ col: 1, kind: "range", min: 50, max: 250 }];
    // PROVENANCE payload — import source (+ checksum/mtime/size), the
    // derived-worksheet lineage link, the version lineage, and import time.
    ds.source = { kind: "path", path: "/data/run1.csv", checksum: "sha256:abc", mtime: 1700000000, size: 42 };
    ds.derivedFrom = { datasetId: "raw1", pipeline: "flatten + smooth" };
    ds.versionOf = "raw1";
    ds.importedAt = "2026-01-01T00:00:00.000Z";
    return ds;
  }

  it("round-trips formulas (incl. unit), pipeline params, units, exclusions, and provenance together", () => {
    const ds = makeFullDataset();
    const [restored] = parse(ser([ds]));
    expect(restored.data.units).toEqual(ds.data.units); // units
    expect(restored.formulas).toEqual(ds.formulas); // formulas (incl. per-column unit)
    expect(restored.corrections).toEqual(ds.corrections); // pipeline parameters
    expect(restored.excludedRows).toEqual(ds.excludedRows); // exclusions
    expect(restored.filter).toEqual(ds.filter); // exclusions
    expect(restored.source).toEqual(ds.source); // provenance
    expect(restored.derivedFrom).toEqual(ds.derivedFrom); // provenance
    expect(restored.versionOf).toBe(ds.versionOf); // provenance
    expect(restored.importedAt).toBe(ds.importedAt); // provenance
  });
});

describe("workspace v2 folder tree", () => {
  it("round-trips the folder tree, active/selection, and expansion", () => {
    const a = { ...makeDataset("a", "in-f1"), folderId: "f1", order: 0 };
    const b = makeDataset("b", "root");
    const ws = parseWorkspace(
      serializeWorkspace({
        datasets: [a, b],
        folders: [
          { id: "f1", name: "XRD", parentId: null, order: 0 },
          { id: "f1a", name: "2024", parentId: "f1", order: 0 },
        ],
        activeId: "b",
        selectedIds: ["a", "b"],
        expandedFolders: ["f1"],
      }),
    );
    expect(ws.folders.map((f) => f.id)).toEqual(["f1", "f1a"]);
    expect(ws.datasets.find((d) => d.id === "a")!.folderId).toBe("f1");
    expect(ws.activeId).toBe("b");
    expect(ws.selectedIds).toEqual(["a", "b"]);
    expect(ws.expandedFolders).toEqual(["f1"]);
  });

  it("prunes a dataset whose folderId points at a missing folder (→ root)", () => {
    const doc = {
      format: WORKSPACE_FORMAT,
      version: 2,
      datasets: [{ ...makeDataset("a", "x"), folderId: "ghost" }],
      folders: [],
    };
    const ws = parseWorkspace(JSON.stringify(doc));
    expect(ws.datasets[0].folderId).toBeUndefined();
  });

  it("reparents a folder whose parent is missing to the root", () => {
    const doc = {
      format: WORKSPACE_FORMAT,
      version: 2,
      datasets: [],
      folders: [{ id: "f2", name: "orphan", parentId: "gone", order: 0 }],
    };
    const ws = parseWorkspace(JSON.stringify(doc));
    expect(ws.folders[0].parentId).toBe(null);
  });

});

describe("workspace folder Properties (GUI_INTERACTION_PLAN #13 sub-item 4)", () => {
  it("round-trips notes/colour/defaultTemplate — additive-optional fields", () => {
    const ws = parseWorkspace(
      serializeWorkspace({
        datasets: [makeDataset("a", "x")],
        folders: [
          { id: "f1", name: "XRD", parentId: null, order: 0, notes: "batch 3", color: "amber", defaultTemplate: "T" },
        ],
      }),
    );
    expect(ws.folders[0]).toMatchObject({ notes: "batch 3", color: "amber", defaultTemplate: "T" });
  });

  it("a legacy folder (no Properties fields at all) loads unchanged", () => {
    const doc = {
      format: WORKSPACE_FORMAT,
      version: 2,
      datasets: [],
      folders: [{ id: "f1", name: "XRD", parentId: null, order: 0 }],
    };
    const ws = parseWorkspace(JSON.stringify(doc));
    expect(ws.folders[0]).toEqual({ id: "f1", name: "XRD", parentId: null, order: 0 });
    expect("notes" in ws.folders[0]).toBe(false);
    expect("color" in ws.folders[0]).toBe(false);
    expect("defaultTemplate" in ws.folders[0]).toBe(false);
  });

  it("drops blank/malformed Properties fields instead of carrying them through", () => {
    const doc = {
      format: WORKSPACE_FORMAT,
      version: 2,
      datasets: [],
      folders: [{ id: "f1", name: "XRD", parentId: null, order: 0, notes: "   ", color: 7, defaultTemplate: "" }],
    };
    const ws = parseWorkspace(JSON.stringify(doc));
    expect(ws.folders[0].notes).toBeUndefined();
    expect(ws.folders[0].color).toBeUndefined();
    expect(ws.folders[0].defaultTemplate).toBeUndefined();
  });
});

describe("workspace v2 folder tree — stale id clamping", () => {
  it("clamps a stale activeId / selection to live dataset ids", () => {
    const doc = {
      format: WORKSPACE_FORMAT,
      version: 2,
      datasets: [makeDataset("a", "x")],
      folders: [],
      activeId: "gone",
      selectedIds: ["a", "gone"],
    };
    const ws = parseWorkspace(JSON.stringify(doc));
    expect(ws.activeId).toBe("a"); // fell back to the first dataset
    expect(ws.selectedIds).toEqual(["a"]);
  });
});

describe("parseWorkspace validation + v1 migration", () => {
  it("rejects non-JSON", () => {
    expect(() => parseWorkspace("not json {{{")).toThrow(/bad JSON/);
  });

  it("rejects a JSON document with the wrong format tag", () => {
    expect(() =>
      parseWorkspace(JSON.stringify({ format: "something-else", version: 1, datasets: [] })),
    ).toThrow(/not a quantized workspace/);
  });

  it("rejects an unsupported version", () => {
    expect(() =>
      parseWorkspace(JSON.stringify({ format: WORKSPACE_FORMAT, version: 99, datasets: [] })),
    ).toThrow(/unsupported workspace version/);
  });

  it("rejects when datasets is missing", () => {
    expect(() => parseWorkspace(JSON.stringify({ format: WORKSPACE_FORMAT, version: 1 }))).toThrow(
      /no datasets/,
    );
  });

  it("rejects a dataset with an invalid data structure", () => {
    const bad = {
      format: WORKSPACE_FORMAT,
      version: 1,
      datasets: [{ id: "a", name: "broken", data: { time: "nope", values: [], labels: [], units: [] } }],
    };
    expect(() => parseWorkspace(JSON.stringify(bad))).toThrow(/invalid data structure/);
  });

  it("migrates a v1 document (datasets only) to an empty folder tree", () => {
    const v1 = {
      format: WORKSPACE_FORMAT,
      version: 1,
      datasets: [makeDataset("a", "legacy"), makeDataset("b", "legacy2")],
    };
    const ws = parseWorkspace(JSON.stringify(v1));
    expect(ws.datasets.map((d) => d.id)).toEqual(["a", "b"]);
    expect(ws.folders).toEqual([]);
    expect(ws.activeId).toBe("a"); // first dataset active by default
    expect(ws.expandedFolders).toEqual([]);
  });

  it("accepts an empty workspace", () => {
    const ws = parseWorkspace(JSON.stringify({ format: WORKSPACE_FORMAT, version: 2, datasets: [] }));
    expect(ws.datasets).toEqual([]);
    expect(ws.activeId).toBe(null);
  });
});

describe("workspace channel modeling types", () => {
  it("preserves per-dataset type overrides (filtering invalid entries)", () => {
    const ds = makeDataset("a", "typed");
    ds.channelTypes = { 0: "nominal", 1: "ordinal" };
    const [restored] = parse(ser([ds]));
    expect(restored.channelTypes).toEqual({ 0: "nominal", 1: "ordinal" });
    const doc = JSON.parse(ser([ds]));
    doc.datasets[0].channelTypes = { 0: "continuous", 2: "bogus" };
    expect(parse(JSON.stringify(doc))[0].channelTypes).toEqual({ 0: "continuous" });
  });
});

// P1.4 (PRIMARY_SOFTWARE_AUDIT_PLAN, Day-1 round-trip gate): `cat_levels`
// lives on `DataStruct` itself (not `Dataset`), so a WELL-FORMED one
// survives .dwk save/reload for free — `isDataStruct` is a structural check
// that narrows `unknown` to `DataStruct` without stripping extra fields,
// and `data: dd.data` originally kept the whole parsed object verbatim.
// UPDATE (P1.4 review round, P2-3/P3-1): workspace.ts is NO LONGER
// untouched — a hand-edited/corrupted `cat_levels` (structurally wrong, not
// just semantically stale) needed a degrade-not-throw repair
// (`sanitizedCatLevels`/`sanitizedDataStruct`) so it can't propagate into
// `lib/categorical.ts`'s accessors as string-indexed garbage. The
// well-formed round trip below is UNCHANGED by that; the corruption tests
// after it pin the new repair.
describe("workspace categorical channel levels (P1.4)", () => {
  it("round-trips a well-formed DataStruct.cat_levels through serializeWorkspace/parseWorkspace unchanged", () => {
    const ds = makeDataset("a", "categorical");
    ds.data = {
      ...ds.data,
      values: [[10, 0], [20, 1], [30, 0]],
      cat_levels: { 1: ["NbAu-1", "NbAu-2"] },
    };
    const [restored] = parse(ser([ds]));
    expect(restored.data.cat_levels).toEqual({ 1: ["NbAu-1", "NbAu-2"] });
    expect(restored.data.values).toEqual([[10, 0], [20, 1], [30, 0]]);
  });

  it("a dataset with no cat_levels round-trips with the key simply absent", () => {
    const ds = makeDataset("a", "plain");
    const [restored] = parse(ser([ds]));
    expect(restored.data.cat_levels).toBeUndefined();
  });

  // P1.4 review P2-3/P3-1: the reviewer's exact corruption shape — a level
  // "list" that is a bare string, not an array of strings. Without the
  // repair, `lib/categorical.ts`'s `levelLabel` would index INTO the string
  // ("AB"[0] === "A") as if it were `["A", "B"]` — plausible-looking but
  // WRONG string-indexed garbage, not a caught error.
  it("drops a corrupted cat_levels entry (string instead of string[]) — no categorical status, no string-indexed garbage", () => {
    const ds = makeDataset("a", "corrupted");
    const doc = JSON.parse(ser([ds]));
    doc.datasets[0].data.cat_levels = { 0: "AB" };
    const [restored] = parse(JSON.stringify(doc));
    expect(restored.data.cat_levels).toBeUndefined();
    expect(isCategoricalChannel(restored.data, 0)).toBe(false);
    expect(levelLabel(restored.data, 0, 0)).toBeNull(); // NOT "A"
    expect(levelLabel(restored.data, 0, 1)).toBeNull(); // NOT "B"
  });

  it("drops only the corrupted channel's entry, keeping a well-formed sibling entry", () => {
    const ds = makeDataset("a", "mixed");
    const doc = JSON.parse(ser([ds]));
    doc.datasets[0].data.cat_levels = { 0: "AB", 1: ["North", "South"] };
    const [restored] = parse(JSON.stringify(doc));
    expect(restored.data.cat_levels).toEqual({ 1: ["North", "South"] });
  });

  it("drops a non-array, non-object cat_levels entirely (e.g. a bare string)", () => {
    const ds = makeDataset("a", "wrong-type");
    const doc = JSON.parse(ser([ds]));
    doc.datasets[0].data.cat_levels = "not even an object";
    const [restored] = parse(JSON.stringify(doc));
    expect(restored.data.cat_levels).toBeUndefined();
  });

  it("drops a level list containing a non-string element", () => {
    const ds = makeDataset("a", "mixed-elems");
    const doc = JSON.parse(ser([ds]));
    doc.datasets[0].data.cat_levels = { 0: ["A", 2, "C"] };
    const [restored] = parse(JSON.stringify(doc));
    expect(restored.data.cat_levels).toBeUndefined();
  });
});

// Origin-import figures (project-organization plan item 5): a graph imported
// from an .opj/.opju must survive save→reload. Before v2 carried them, a
// reload silently dropped every figure (`useApp.loadWorkspace` reset the slot).
const originFig = (overrides: Partial<OriginFigure> = {}): OriginFigure => ({
  name: "Graph1",
  x_from: 0,
  x_to: 100,
  x_log: false,
  y_from: 1,
  y_to: 1e6,
  y_log: true,
  n_curves: 1,
  annotations: [],
  ...overrides,
});
const figEntry = (over: Partial<OriginFigureEntry> = {}): OriginFigureEntry => ({
  id: "f1",
  stem: "Moke",
  figure: originFig(),
  datasetId: "a",
  siblingIds: ["a", "b"],
  ...over,
});

describe("workspace originFigures persistence", () => {
  it("round-trips figures attached to surviving datasets", () => {
    const datasets = [makeDataset("a", "first"), makeDataset("b", "second")];
    const entry = figEntry();
    const loaded = parseWorkspace(serializeWorkspace({ datasets, originFigures: [entry] }));
    expect(loaded.originFigures).toHaveLength(1);
    expect(loaded.originFigures[0]).toEqual(entry);
    expect(loaded.originFigures[0].figure).toEqual(originFig());
  });

  it("round-trips explicit source mappings and drops targets outside the surviving import", () => {
    const datasets = [makeDataset("a", "first"), makeDataset("b", "second")];
    const entry = figEntry({ sourceOverrides: { Missing: "b", "": "a", Gone: "gone" } });
    const loaded = parseWorkspace(serializeWorkspace({ datasets, originFigures: [entry] }));
    expect(loaded.originFigures[0].sourceOverrides).toEqual({ Missing: "b", "": "a" });
  });

  it("preserves original saved-preview bytes and attribution metadata", () => {
    const saved_preview = {
      format: "png" as const,
      mime: "image/png" as const,
      width: 200,
      height: 155,
      sha256: "b".repeat(64),
      data: "iVBORw0KGgo=",
      confidence: "exact_page" as const,
      page_name: "Graph1",
    };
    const entry = figEntry({ figure: originFig({ saved_preview }) });
    const loaded = parseWorkspace(serializeWorkspace({
      datasets: [makeDataset("a", "first")],
      originFigures: [entry],
    }));
    expect(loaded.originFigures[0].figure.saved_preview).toEqual(saved_preview);
  });

  it("clamps a dangling datasetId to null and prunes dead siblingIds", () => {
    // Figure references dataset "gone", which is not in the library on reload.
    const datasets = [makeDataset("a", "first")];
    const entry = figEntry({ datasetId: "gone", siblingIds: ["a", "gone"] });
    const loaded = parseWorkspace(serializeWorkspace({ datasets, originFigures: [entry] }));
    expect(loaded.originFigures[0].datasetId).toBeNull();
    expect(loaded.originFigures[0].siblingIds).toEqual(["a"]);
  });

  it("keeps a legitimately-unbound (null) figure and defaults missing siblingIds", () => {
    const datasets = [makeDataset("a", "first")];
    const doc = JSON.parse(serializeWorkspace({ datasets }));
    doc.originFigures = [{ id: "f2", stem: "x", figure: originFig(), datasetId: null }];
    const loaded = parseWorkspace(JSON.stringify(doc));
    expect(loaded.originFigures[0].datasetId).toBeNull();
    expect(loaded.originFigures[0].siblingIds).toEqual([]);
  });

  it("drops malformed figure entries", () => {
    const datasets = [makeDataset("a", "first")];
    const doc = JSON.parse(serializeWorkspace({ datasets }));
    doc.originFigures = [
      { id: "ok", stem: "s", figure: {}, datasetId: "a", siblingIds: [] },
      null,
      { id: 5, stem: "s", figure: {} }, // id not a string
      { id: "nofig", stem: "s", datasetId: "a" }, // no figure
      { id: "badfig", stem: "s", figure: "nope", datasetId: null }, // figure not an object
    ];
    const loaded = parseWorkspace(JSON.stringify(doc));
    expect(loaded.originFigures.map((f) => f.id)).toEqual(["ok"]);
  });

  it("defaults to an empty array for a v1 doc (no originFigures field)", () => {
    const datasets = [makeDataset("a", "first")];
    const doc = JSON.parse(serializeWorkspace({ datasets }));
    doc.version = 1;
    delete doc.originFigures;
    delete doc.folders;
    const loaded = parseWorkspace(JSON.stringify(doc));
    expect(loaded.originFigures).toEqual([]);
  });
});

describe("workspace Origin fidelity persistence", () => {
  const fidelity: OriginFidelityEntry = {
    id: "origin-fidelity-a-0",
    stem: "Moke",
    siblingIds: ["a", "b"],
    manifest: {
      version: 1,
      container: "opj",
      status: "best_effort",
      graph_records_total: 3,
      graph_records_actionable: 2,
      graph_records_filtered: 1,
      omissions: ["graphic_objects"],
      filtered_figures: [
        { index: 2, name: "SYSTEM", layer: null, reason: "no bound curves" },
      ],
    },
  };

  it("round-trips a versioned project manifest and prunes dead siblings", () => {
    const datasets = [makeDataset("a", "first")];
    const loaded = parseWorkspace(
      serializeWorkspace({ datasets, originFidelity: [fidelity] }),
    );
    expect(loaded.originFidelity).toEqual([{ ...fidelity, siblingIds: ["a"] }]);
  });

  it("drops malformed/unsupported manifests and defaults missing data", () => {
    const datasets = [makeDataset("a", "first")];
    const doc = JSON.parse(serializeWorkspace({ datasets }));
    doc.originFidelity = [
      { ...fidelity, manifest: { ...fidelity.manifest, version: 99 } },
      { ...fidelity, id: 4 },
    ];
    expect(parseWorkspace(JSON.stringify(doc)).originFidelity).toEqual([]);
    delete doc.originFidelity;
    expect(parseWorkspace(JSON.stringify(doc)).originFidelity).toEqual([]);
  });
});

describe("workspace report persistence (#36)", () => {
  const repEntry = (over: Partial<ReportEntry> = {}): ReportEntry => ({
    id: "rep-1",
    name: "Linear fit — first",
    datasetId: "a",
    report: {
      title: "Linear fit — first",
      sections: [
        {
          title: "Fit results",
          blocks: [
            { type: "text", text: "Model: Linear" },
            { type: "params", params: [{ name: "slope", value: 2, error: 0.1 }] },
          ],
        },
      ],
      created: "2026-07-07T00:00:00+00:00",
    },
    ...over,
  });

  it("round-trips a report attached to a surviving dataset", () => {
    const datasets = [makeDataset("a", "first")];
    const loaded = parseWorkspace(serializeWorkspace({ datasets, reports: [repEntry()] }));
    expect(loaded.reports).toHaveLength(1);
    expect(loaded.reports[0]).toEqual(repEntry());
  });

  it("keeps the report but clamps a dangling datasetId to null", () => {
    const datasets = [makeDataset("a", "first")];
    const loaded = parseWorkspace(
      serializeWorkspace({ datasets, reports: [repEntry({ datasetId: "gone" })] }),
    );
    expect(loaded.reports).toHaveLength(1);
    expect(loaded.reports[0].datasetId).toBeNull();
  });

  it("drops malformed report entries (invalid sheet) and defaults absent field", () => {
    const datasets = [makeDataset("a", "first")];
    const doc = JSON.parse(serializeWorkspace({ datasets }));
    expect(doc.reports).toEqual([]); // serialized default
    doc.reports = [
      repEntry(),
      { id: "bad", name: "x", datasetId: null, report: { title: 7, sections: [] } },
      null,
    ];
    const loaded = parseWorkspace(JSON.stringify(doc));
    expect(loaded.reports.map((r) => r.id)).toEqual(["rep-1"]);
    // v1/older docs without a reports key parse to an empty list
    delete doc.reports;
    expect(parseWorkspace(JSON.stringify(doc)).reports).toEqual([]);
  });

  // P3.6: a figure block sent from a plot carries its `/api/export/figure`
  // spec; it must survive .dwk save/reopen byte-for-byte, and a corrupted one
  // must cost only that spec (with a migration warning), never the report.
  const specBlock = {
    type: "figure" as const,
    name: "scan",
    caption: "Fig. 1",
    spec: {
      dataset: { time: [0, 1], values: [[1, null]], labels: ["A"], units: ["u"], metadata: {} },
      y_keys: [0],
      fmt: "svg",
      style: "aps",
      overrides: { legend: { show: true, loc: "upper right" } },
    },
  };

  it("round-trips a spec-carrying figure block unchanged", () => {
    const datasets = [makeDataset("a", "first")];
    const entry = repEntry({
      report: { title: "Figures", sections: [{ title: "Figures", blocks: [specBlock] }] },
    });
    const loaded = parseWorkspace(serializeWorkspace({ datasets, reports: [entry] }));
    // The spec's missing cell (null, as the export wire writes it) reopens as
    // NaN (the persisted-cell contract for a DataStruct); both post to
    // /api/export/figure as the same JSON, so the request is unchanged.
    expect(JSON.stringify(loaded.reports[0])).toBe(JSON.stringify(entry));
    expect(loaded.migrationWarnings).toEqual([]);
  });

  it("strips a malformed figure spec (keeping the block and report) and says so", () => {
    const datasets = [makeDataset("a", "first")];
    const doc = JSON.parse(serializeWorkspace({ datasets }));
    doc.reports = [
      {
        id: "rep-9",
        name: "Figs",
        datasetId: null,
        report: {
          title: "Figs",
          sections: [{ title: "Figures", blocks: [{ ...specBlock, spec: "not-a-spec" }, specBlock, { ...specBlock, name: "arr", spec: [1] }] }],
        },
      },
    ];
    const loaded = parseWorkspace(JSON.stringify(doc));
    const blocks = loaded.reports[0].report.sections[0].blocks;
    expect(blocks).toHaveLength(3);
    expect(blocks[0]).toEqual({ type: "figure", name: "scan", caption: "Fig. 1" });
    // The raw `null` cell written straight into this doc is a legacy null, read
    // as NaN (2026-10-03 ruling); the export request JSON is unchanged.
    expect(JSON.stringify(blocks[1])).toBe(JSON.stringify(specBlock));
    expect(blocks[2]).not.toHaveProperty("spec");
    expect(loaded.migrationWarnings.filter((w) => /render spec/.test(w))).toEqual([
      'report "Figs": figure "scan" had an unreadable render spec and is now a reference only',
      'report "Figs": figure "arr" had an unreadable render spec and is now a reference only',
    ]);
  });
});

describe("workspace pending lazy-book reference (ORIGIN_FILE_DECODE_PLAN #38)", () => {
  it("round-trips a pending dataset's BookSource (path-sourced)", () => {
    const ds = makeDataset("a", "lazy book");
    ds.pending = { kind: "path", path: "/data/PNR.opj", bookId: "Book2", rows: 5000, cols: 4 };
    const [restored] = parse(ser([ds]));
    expect(restored.pending).toEqual(ds.pending);
  });

  it("round-trips a pending dataset's BookSource (upload-sourced)", () => {
    const ds = makeDataset("a", "lazy book");
    ds.pending = { kind: "upload", token: "abc123", bookId: "Book2", rows: 5000, cols: 4 };
    const [restored] = parse(ser([ds]));
    expect(restored.pending).toEqual(ds.pending);
  });

  // F-590: a stub made before the channels stood in the sheet's order is read again in the file's order.
  it("marks a stub without the sheet-order stamp as file order, and one with it not", () => {
    const meta = (extra: Record<string, unknown>) => ({ origin_column_names: ["B", "D", "C"], ...extra });
    const old = makeDataset("a", "old stub");
    old.data = { ...old.data, metadata: meta({}) };
    old.pending = { kind: "path", path: "/data/p.opju", bookId: "Book2", rows: 5, cols: 3 };
    const fresh = makeDataset("b", "new stub");
    fresh.data = { ...fresh.data, metadata: meta({ origin_channel_order: "sheet" }) };
    fresh.pending = { ...old.pending };
    const one = makeDataset("c", "one channel");
    one.data = { ...one.data, metadata: { origin_column_names: ["B"] } };
    one.pending = { ...old.pending };
    const [a, b, c] = parse(ser([old, fresh, one]));
    expect(a.pending).toEqual({ ...old.pending, fileOrder: true });
    expect(b.pending).toEqual(fresh.pending);
    expect(c.pending).toEqual(one.pending);
    expect(parse(ser([a]))[0].pending).toEqual({ ...old.pending, fileOrder: true }); // survives a second save
  });

  // F-781: a stub from before date columns were converted is read in day numbers again; a new one is not.
  it("marks an Origin stub without the date-rule stamp as raw dates, and one with it not", () => {
    const stub = (extra: Record<string, unknown>) => {
      const d = makeDataset("a", "stub");
      d.data = { ...d.data, metadata: { origin_book: "Dates", ...extra } };
      d.pending = { kind: "path", path: "/data/p.opju", bookId: "Dates", rows: 5, cols: 1 };
      return d;
    };
    const plain = makeDataset("p", "not an Origin book");
    plain.pending = { kind: "path", path: "/data/p.opju", bookId: "Dates", rows: 5, cols: 1 };
    const [old, fresh, other] = parse(ser([stub({}), stub({ origin_dates: { converted: ["A"], kept: {} } }), plain]));
    expect(old.pending).toMatchObject({ rawDates: true });
    expect(fresh.pending?.rawDates).toBeUndefined();
    expect(other.pending?.rawDates).toBeUndefined();
  });

  // BUG-006 site 9's flag through the SAVE/LOAD hop. Round 4 deleted
  // `parsePending`'s `previewSampled` spread and the whole suite stayed green, so
  // nothing pinned it: save a workspace, reload, and every pending book silently
  // reverts to fail-closed (text columns hidden, edits refused).
  it("round-trips previewSampled: false — the value that UN-hides text columns", () => {
    const ds = makeDataset("a", "lazy book");
    ds.pending = { kind: "path", path: "/p.opj", bookId: "B2", rows: 180, cols: 1, previewSampled: false };
    const [restored] = parse(ser([ds]));
    expect(restored.pending?.previewSampled).toBe(false);
  });

  it("round-trips previewSampled: true", () => {
    const ds = makeDataset("a", "lazy book");
    ds.pending = { kind: "upload", token: "t", bookId: "B2", rows: 5000, cols: 1, previewSampled: true };
    const [restored] = parse(ser([ds]));
    expect(restored.pending?.previewSampled).toBe(true);
  });

  // Group T: `preview_source_rows` rides in the PREVIEW's own metadata, so unlike
  // `previewSampled` it needs no `parsePending` clause — but that is a claim about
  // `serializeWorkspace` writing `d.data` whole and `sanitizeDataStruct` leaving
  // unknown metadata keys alone, and both are exactly the kind of thing a future
  // metadata allowlist would break silently. Reopen a saved project and a sampled
  // book's category labels must still read A0/B1/C2, not 0/1/2.
  it("round-trips a preview's preview_source_rows map (it lives in metadata, not pending)", () => {
    const ds = makeDataset("a", "lazy book");
    ds.data = { ...ds.data, metadata: { ...ds.data.metadata, preview_source_rows: [1, 2, 4] } };
    ds.pending = { kind: "path", path: "/p.opj", bookId: "B2", rows: 500, cols: 2, previewSampled: true };
    const [restored] = parse(ser([ds]));
    expect(restored.data.metadata?.["preview_source_rows"]).toEqual([1, 2, 4]);
    expect(restored.data.metadata?.["source"]).toBe("test"); // the rest of metadata too
  });

  // BUG-009's booked load-path item, closed 2026-09-28 WITHOUT a code change: the
  // restore clamps `excludedRows` against `data.time.length`, which on a pending
  // dataset is the PREVIEW's row count. Since PR #388 that is the right space, not
  // the bug it was booked as: a pending dataset's exclusions stay in preview rows
  // until `installBookData` maps them through `preview_source_rows` (the mapping
  // itself is pinned in store/useApp.test.ts). So the clamp keeps every index that
  // names a preview row and drops one that cannot — even one that WOULD be a valid
  // row of the full book, because it does not mean that row here.
  it("clamps a pending dataset's exclusions to its PREVIEW rows — the space they live in until it loads", () => {
    const ds = makeDataset("a", "lazy book"); // 3 preview rows
    ds.data = { ...ds.data, metadata: { ...ds.data.metadata, preview_source_rows: [0, 7, 400] } };
    ds.pending = { kind: "path", path: "/p.opj", bookId: "B2", rows: 500, cols: 2, previewSampled: true };
    const doc = JSON.parse(ser([ds]));
    doc.datasets[0].excludedRows = [1, 2, 7]; // 7 < 500 source rows, but no preview row
    const [restored] = parse(JSON.stringify(doc));
    expect(restored.excludedRows).toEqual([1, 2]);
    expect(restored.pending).toEqual(ds.pending);
    expect(restored.data.metadata?.["preview_source_rows"]).toEqual([0, 7, 400]);
  });

  it("does NOT invent previewSampled for a legacy .dwk that never had it", () => {
    // Absent must stay absent, so `rowsAreSampled`'s `!== false` fails closed
    // rather than a default here quietly deciding the question. Also keeps a legacy
    // file round-tripping byte-identically.
    const ds = makeDataset("a", "lazy book");
    ds.pending = { kind: "path", path: "/p.opj", bookId: "B2", rows: 5000, cols: 1 };
    const [restored] = parse(ser([ds]));
    expect(restored.pending).toEqual(ds.pending);
    expect("previewSampled" in (restored.pending as object)).toBe(false);
  });

  it("omits pending when absent (the normal, fully-resolved case)", () => {
    const [restored] = parse(ser([makeDataset("a", "normal")]));
    expect(restored.pending).toBeUndefined();
    expect(ser([makeDataset("a", "normal")])).not.toContain("pending");
  });

  it("drops a malformed pending ref rather than restoring garbage", () => {
    // Deliberately malformed payloads (missing/wrong-typed fields) — loosely
    // typed (`pending: unknown`) since a real BookSource can't express them.
    const doc = JSON.parse(ser([makeDataset("a", "x")])) as {
      datasets: (Omit<Dataset, "pending"> & { pending?: unknown })[];
    };
    // missing bookId
    doc.datasets[0].pending = { kind: "path", path: "/p.opj", rows: 1, cols: 1 };
    expect(parseWorkspace(JSON.stringify(doc)).datasets[0].pending).toBeUndefined();
    // kind "path" but no path string
    doc.datasets[0].pending = { kind: "path", bookId: "B1", rows: 1, cols: 1 };
    expect(parseWorkspace(JSON.stringify(doc)).datasets[0].pending).toBeUndefined();
    // kind "upload" but no token string
    doc.datasets[0].pending = { kind: "upload", bookId: "B1", rows: 1, cols: 1 };
    expect(parseWorkspace(JSON.stringify(doc)).datasets[0].pending).toBeUndefined();
    // unknown kind
    doc.datasets[0].pending = { kind: "carrier-pigeon", bookId: "B1" };
    expect(parseWorkspace(JSON.stringify(doc)).datasets[0].pending).toBeUndefined();
  });

  it("defaults rows/cols to 0 when a legacy/hand-edited pending omits them", () => {
    const doc = JSON.parse(ser([makeDataset("a", "x")])) as {
      datasets: (Omit<Dataset, "pending"> & { pending?: unknown })[];
    };
    doc.datasets[0].pending = { kind: "path", path: "/p.opj", bookId: "B1" };
    const restored = parseWorkspace(JSON.stringify(doc)).datasets[0].pending;
    expect(restored).toEqual({ kind: "path", path: "/p.opj", bookId: "B1", rows: 0, cols: 0 });
  });
});

describe("workspace source reference (MAIN_PLAN #10, re-import from source)", () => {
  it("round-trips a dataset's source path", () => {
    const ds = makeDataset("a", "x");
    ds.source = { kind: "path", path: "/data/sample.dat" };
    const restored = parse(ser([ds]))[0];
    expect(restored.source).toEqual(ds.source);
  });

  it("omits source when absent (a browser upload never has one)", () => {
    const restored = parse(ser([makeDataset("a", "normal")]))[0];
    expect(restored.source).toBeUndefined();
    const doc = JSON.parse(ser([makeDataset("a", "normal")])) as { datasets: Record<string, unknown>[] };
    expect("source" in doc.datasets[0]).toBe(false);
  });

  it("drops a malformed source rather than restoring garbage", () => {
    const doc = JSON.parse(ser([makeDataset("a", "x")])) as {
      datasets: (Omit<Dataset, "source"> & { source?: unknown })[];
    };
    doc.datasets[0].source = { kind: "upload" }; // wrong kind
    expect(parseWorkspace(JSON.stringify(doc)).datasets[0].source).toBeUndefined();

    doc.datasets[0].source = { kind: "path" }; // missing path
    expect(parseWorkspace(JSON.stringify(doc)).datasets[0].source).toBeUndefined();

    doc.datasets[0].source = { kind: "path", path: "" }; // empty path
    expect(parseWorkspace(JSON.stringify(doc)).datasets[0].source).toBeUndefined();
  });

  // P1.7 P1-B (adversarial review): parseSource used to reconstruct a bare
  // {kind,path}, silently dropping checksum/mtime/size on every save/reload
  // — defeating box 5's "changed source" protection the moment a project is
  // reopened. RED-FIRST against the current parseSource.
  it("round-trips a source's checksum/mtime/size provenance, not just its path", () => {
    const ds = makeDataset("a", "x");
    ds.source = { kind: "path", path: "/data/sample.dat", checksum: "sha256:abc", mtime: 1700000000, size: 42 };
    const restored = parse(ser([ds]))[0];
    expect(restored.source).toEqual(ds.source);
  });

  it("drops an invalid checksum/mtime/size rather than restoring garbage", () => {
    const doc = JSON.parse(ser([makeDataset("a", "x")])) as {
      datasets: (Omit<Dataset, "source"> & { source?: unknown })[];
    };
    doc.datasets[0].source = { kind: "path", path: "/data/x.dat", checksum: 123, mtime: "later", size: "big" };
    const restored = parseWorkspace(JSON.stringify(doc)).datasets[0].source;
    expect(restored).toEqual({ kind: "path", path: "/data/x.dat" });
  });
});

// P1.7 PR 3 (Pack Project, frontend half): a packed project's dataset
// sources are written `kind: "bundle"` (bundle-relative, see
// lib/bundlePath.ts) rather than `kind: "path"` — but ONLY when the
// serializer is told a `projectDir` and the live `source.path` sits
// directly under `<projectDir>/sources/` (derived FRESH at every save,
// review round #1/#2 — no parse-time field is recalled); anywhere else (a
// different Save As destination, no known directory at all, a
// case-different directory on the same volume) it falls back to the
// ordinary absolute `kind: "path"` shape. In memory, `Dataset.source.kind`
// is ALWAYS "path" — this is a save/load-boundary-only distinction.
describe("workspace bundle-relative source (P1.7 PR 3, Pack Project)", () => {
  const PACKED_DOC = {
    format: WORKSPACE_FORMAT,
    version: 4,
    datasets: [
      {
        ...makeDataset("a", "x"),
        source: { kind: "bundle", path: "sources/run1.csv" },
      },
    ],
    folders: [],
  };

  it("resolves a packed bundle source to an absolute path under projectDir", () => {
    const restored = parseWorkspace(JSON.stringify(PACKED_DOC), undefined, { projectDir: "/proj" }).datasets[0];
    expect(restored.source).toEqual({
      kind: "path",
      path: "/proj/sources/run1.csv",
    });
  });

  it("degrades to no source when parsed with no projectDir (browser-picker path)", () => {
    const restored = parseWorkspace(JSON.stringify(PACKED_DOC)).datasets[0];
    expect(restored.source).toBeUndefined();
  });

  // PR 3 review finding #3: `parentDirectory`'s "" no-directory sentinel
  // (a project path with no separator) must degrade a bundle source exactly
  // like "no projectDir at all" — never resolve against a bogus
  // root-anchored path.
  it("degrades to no source when parsed with an EMPTY projectDir", () => {
    const restored = parseWorkspace(JSON.stringify(PACKED_DOC), undefined, { projectDir: "" }).datasets[0];
    expect(restored.source).toBeUndefined();
  });

  it("degrades to no source for a traversal path even with a projectDir — no extra migration warning", () => {
    const doc = {
      ...PACKED_DOC,
      datasets: [{ ...PACKED_DOC.datasets[0], source: { kind: "bundle", path: "sources/../escape.csv" } }],
    };
    const loaded = parseWorkspace(JSON.stringify(doc), undefined, { projectDir: "/proj" });
    expect(loaded.datasets[0].source).toBeUndefined();
    // Same silent-drop convention as every other malformed `source` case
    // above (no `parseWorkspace` throw, no migrationWarnings entry).
    expect(loaded.migrationWarnings).toEqual([]);
  });

  it("round-trips: parse with projectDir, then re-serialize with the SAME projectDir reproduces kind:bundle byte-for-byte", () => {
    const loaded = parseWorkspace(JSON.stringify(PACKED_DOC), undefined, { projectDir: "/proj" });
    const reserialized = JSON.parse(
      serializeWorkspace({ datasets: loaded.datasets }, { projectDir: "/proj" }),
    ) as { datasets: Record<string, unknown>[] };
    expect(reserialized.datasets[0].source).toEqual({ kind: "bundle", path: "sources/run1.csv" });
  });

  it("Save As elsewhere: re-serializing with a DIFFERENT projectDir writes an absolute kind:path instead", () => {
    const loaded = parseWorkspace(JSON.stringify(PACKED_DOC), undefined, { projectDir: "/proj" });
    const reserialized = JSON.parse(
      serializeWorkspace({ datasets: loaded.datasets }, { projectDir: "/elsewhere" }),
    ) as { datasets: Record<string, unknown>[] };
    expect(reserialized.datasets[0].source).toEqual({ kind: "path", path: "/proj/sources/run1.csv" });
  });

  it("no projectDir at serialize time writes an absolute kind:path (autosave/browser-download shape)", () => {
    const loaded = parseWorkspace(JSON.stringify(PACKED_DOC), undefined, { projectDir: "/proj" });
    const reserialized = JSON.parse(serializeWorkspace({ datasets: loaded.datasets })) as {
      datasets: Record<string, unknown>[];
    };
    expect(reserialized.datasets[0].source).toEqual({ kind: "path", path: "/proj/sources/run1.csv" });
  });

  // PR 3 review finding #3: an empty projectDir at SERIALIZE time (a quick
  // save whose current project path has no directory separator, e.g. a
  // bare "workspace.dwk") must write absolute, not attempt a bundle-relative
  // derivation against a bogus root-anchored prefix.
  it("an EMPTY projectDir at serialize time writes an absolute kind:path, never a bundle derivation", () => {
    const loaded = parseWorkspace(JSON.stringify(PACKED_DOC), undefined, { projectDir: "/proj" });
    const reserialized = JSON.parse(
      serializeWorkspace({ datasets: loaded.datasets }, { projectDir: "" }),
    ) as { datasets: Record<string, unknown>[] };
    expect(reserialized.datasets[0].source).toEqual({ kind: "path", path: "/proj/sources/run1.csv" });
  });

  // Case sensitivity (PR 3 review finding #1/#2 — the bug this design
  // change subsumes): a case-DIFFERENT directory on the same volume must
  // never be treated as the source's own bundle directory.
  it("Save As into a case-different directory writes an absolute kind:path (never case-folds)", () => {
    const loaded = parseWorkspace(JSON.stringify(PACKED_DOC), undefined, { projectDir: "/proj" });
    const reserialized = JSON.parse(
      serializeWorkspace({ datasets: loaded.datasets }, { projectDir: "/Proj" }),
    ) as { datasets: Record<string, unknown>[] };
    expect(reserialized.datasets[0].source).toEqual({ kind: "path", path: "/proj/sources/run1.csv" });
  });

  // A source rebuilt by relink (a fresh {kind,path,...} object with no
  // memory of ever being resolved from a bundle entry) still serializes as
  // kind:bundle when its NEW path happens to sit under the SAME project's
  // sources/ — the design point of deriving fresh from `path` rather than
  // recalling a parse-time field: there is no field to have forgotten.
  it("a freshly-built path source under <projectDir>/sources/ (e.g. post-relink) still serializes as kind:bundle", () => {
    const relinked = { kind: "path" as const, path: "/proj/sources/relinked.csv" };
    const reserialized = JSON.parse(
      serializeWorkspace(
        { datasets: [{ ...makeDataset("a", "x"), source: relinked }] },
        { projectDir: "/proj" },
      ),
    ) as { datasets: Record<string, unknown>[] };
    expect(reserialized.datasets[0].source).toEqual({ kind: "bundle", path: "sources/relinked.csv" });
  });

  it("carries packedFrom through resolve, round-trip, and elsewhere-save", () => {
    const doc = {
      ...PACKED_DOC,
      datasets: [
        {
          ...PACKED_DOC.datasets[0],
          source: { kind: "bundle", path: "sources/run1.csv", packedFrom: "/orig/run1.csv" },
        },
      ],
    };
    const loaded = parseWorkspace(JSON.stringify(doc), undefined, { projectDir: "/proj" });
    expect(loaded.datasets[0].source).toEqual({
      kind: "path",
      path: "/proj/sources/run1.csv",
      packedFrom: "/orig/run1.csv",
    });
    const sameDir = JSON.parse(
      serializeWorkspace({ datasets: loaded.datasets }, { projectDir: "/proj" }),
    ) as { datasets: Record<string, unknown>[] };
    expect(sameDir.datasets[0].source).toEqual({
      kind: "bundle",
      path: "sources/run1.csv",
      packedFrom: "/orig/run1.csv",
    });
    const otherDir = JSON.parse(
      serializeWorkspace({ datasets: loaded.datasets }, { projectDir: "/elsewhere" }),
    ) as { datasets: Record<string, unknown>[] };
    expect(otherDir.datasets[0].source).toEqual({
      kind: "path",
      path: "/proj/sources/run1.csv",
      packedFrom: "/orig/run1.csv",
    });
  });

  // P1.7 PR 5 audit item 9: the test above ("carries packedFrom through
  // resolve, round-trip, and elsewhere-save") proves `packedFrom` alone
  // survives a full parseWorkspace -> serializeWorkspace round trip for a
  // BUNDLE source; `datasetSource.test.ts` separately proves `checksum`/
  // `mtime`/`size` survive `parseDatasetSource`'s bundle resolve in
  // isolation. Neither exercises all four fields TOGETHER through the full
  // parse -> serialize -> parse cycle a real packed-project save/reopen
  // actually performs — this closes that gap directly.
  it("carries checksum, mtime, size, AND packedFrom together through a full bundle-source round trip", () => {
    const doc = {
      ...PACKED_DOC,
      datasets: [
        {
          ...PACKED_DOC.datasets[0],
          source: {
            kind: "bundle",
            path: "sources/run1.csv",
            checksum: "sha256:" + "a".repeat(64),
            mtime: 1700000000,
            size: 12345,
            packedFrom: "/orig/run1.csv",
          },
        },
      ],
    };

    const loaded = parseWorkspace(JSON.stringify(doc), undefined, { projectDir: "/proj" });
    expect(loaded.datasets[0].source).toEqual({
      kind: "path",
      path: "/proj/sources/run1.csv",
      checksum: "sha256:" + "a".repeat(64),
      mtime: 1700000000,
      size: 12345,
      packedFrom: "/orig/run1.csv",
    });

    const reserialized = JSON.parse(
      serializeWorkspace({ datasets: loaded.datasets }, { projectDir: "/proj" }),
    ) as { datasets: Record<string, unknown>[] };
    expect(reserialized.datasets[0].source).toEqual({
      kind: "bundle",
      path: "sources/run1.csv",
      checksum: "sha256:" + "a".repeat(64),
      mtime: 1700000000,
      size: 12345,
      packedFrom: "/orig/run1.csv",
    });

    // A second full parse of the RE-SERIALIZED document (a genuine reopen
    // of the file just saved) still carries every field — not merely a
    // single hop each direction.
    const reloaded = parseWorkspace(
      JSON.stringify(reserialized),
      undefined,
      { projectDir: "/proj" },
    );
    expect(reloaded.datasets[0].source).toEqual(loaded.datasets[0].source);
  });

  it("an ordinary (unpacked) v1-v4 workspace with plain kind:path sources re-serializes identically, projectDir or not", () => {
    const ds = makeDataset("a", "x");
    ds.source = { kind: "path", path: "/data/sample.dat", checksum: "sha256:abc", mtime: 1700000000, size: 42 };
    const withDir = JSON.parse(
      serializeWorkspace({ datasets: [ds] }, { projectDir: "/proj" }),
    ) as { datasets: Record<string, unknown>[] };
    const withoutDir = JSON.parse(serializeWorkspace({ datasets: [ds] })) as {
      datasets: Record<string, unknown>[];
    };
    expect(withDir.datasets[0].source).toEqual(ds.source);
    expect(withoutDir.datasets[0].source).toEqual(ds.source);
  });

  // PR 3 review finding #4: a WORKBOOK's own `source` (import provenance)
  // gets the identical kind:bundle/kind:path treatment a dataset's source
  // does, routed through the same serialize/parse pair — not written/read
  // verbatim, which used to leak an absolute path even for a packed
  // project saved back into its own bundle.
  it("a workbook's source round-trips as kind:bundle when saved back into its own bundle directory", () => {
    const workbooks: WorkbookNode[] = [
      { id: "wb1", name: "run1", source: { kind: "path", path: "/proj/sources/run1.csv" } },
    ];
    const savedBack = JSON.parse(
      serializeWorkspace({ datasets: [makeDataset("a", "x")], workbooks }, { projectDir: "/proj" }),
    ) as { workbooks: Record<string, unknown>[] };
    expect(savedBack.workbooks[0].source).toEqual({ kind: "bundle", path: "sources/run1.csv" });

    const loaded = parseWorkspace(JSON.stringify(savedBack), undefined, { projectDir: "/proj" });
    expect(loaded.workbooks[0].source).toEqual({ kind: "path", path: "/proj/sources/run1.csv" });
  });

  it("a workbook's source writes an absolute kind:path with no projectDir or a different one", () => {
    const workbooks: WorkbookNode[] = [
      { id: "wb1", name: "run1", source: { kind: "path", path: "/proj/sources/run1.csv" } },
    ];
    const noDir = JSON.parse(
      serializeWorkspace({ datasets: [makeDataset("a", "x")], workbooks }),
    ) as { workbooks: Record<string, unknown>[] };
    expect(noDir.workbooks[0].source).toEqual({ kind: "path", path: "/proj/sources/run1.csv" });

    const elsewhere = JSON.parse(
      serializeWorkspace({ datasets: [makeDataset("a", "x")], workbooks }, { projectDir: "/elsewhere" }),
    ) as { workbooks: Record<string, unknown>[] };
    expect(elsewhere.workbooks[0].source).toEqual({ kind: "path", path: "/proj/sources/run1.csv" });
  });

  it("a workbook's persisted kind:bundle source degrades to no source with no projectDir at parse time", () => {
    const doc = {
      format: WORKSPACE_FORMAT,
      version: 4,
      datasets: [makeDataset("a", "x")],
      folders: [],
      workbooks: [{ id: "wb1", name: "run1", source: { kind: "bundle", path: "sources/run1.csv" } }],
    };
    const loaded = parseWorkspace(JSON.stringify(doc));
    expect(loaded.workbooks[0].source).toBeUndefined();
  });
});

describe("workspace versionOf (P1.7 box 5: import as new version)", () => {
  it("round-trips versionOf so a reopened project still knows a dataset's lineage", () => {
    const ds = makeDataset("copy", "x (new version)");
    ds.versionOf = "orig-id";
    const restored = parse(ser([ds]))[0];
    expect(restored.versionOf).toBe("orig-id");
  });

  it("omits versionOf when absent", () => {
    const restored = parse(ser([makeDataset("a", "normal")]))[0];
    expect(restored.versionOf).toBeUndefined();
    const doc = JSON.parse(ser([makeDataset("a", "normal")])) as { datasets: Record<string, unknown>[] };
    expect("versionOf" in doc.datasets[0]).toBe(false);
  });
});

describe("workspace v3 (gap #5): pipeline + recalc mode + fit specs", () => {
  it("round-trips the typed pipeline, recalc mode, and per-dataset fit specs", () => {
    const datasets = [makeDataset("a", "first")];
    (datasets[0] as { fitSpec?: { model: string } }).fitSpec = { model: "Gaussian" };
    const steps = [
      {
        id: "step-1",
        kind: "expression" as const,
        label: "Add column r",
        code: 'qz.addColumn("r", "A * 2")',
        params: { name: "r", expr: "A * 2" },
        enabled: false,
      },
    ];
    const loaded = parseWorkspace(
      serializeWorkspace({ datasets, macroSteps: steps, recalcMode: "manual" }),
    );
    expect(loaded.recalcMode).toBe("manual");
    expect(loaded.macroSteps).toHaveLength(1);
    expect(loaded.macroSteps[0].kind).toBe("expression");
    expect(loaded.macroSteps[0].params).toEqual({ name: "r", expr: "A * 2" });
    expect(loaded.macroSteps[0].enabled).toBe(false);
    expect(loaded.datasets[0].fitSpec).toEqual({ model: "Gaussian" });
  });

  it("v1/v2 docs load with safe defaults (empty pipeline, auto mode)", () => {
    const doc = JSON.parse(serializeWorkspace({ datasets: [makeDataset("a", "x")] }));
    doc.version = 2;
    delete doc.pipeline;
    delete doc.recalcMode;
    const loaded = parseWorkspace(JSON.stringify(doc));
    expect(loaded.macroSteps).toEqual([]);
    expect(loaded.recalcMode).toBe("auto");
  });

  it("drops malformed persisted steps and invalid fit specs", () => {
    const doc = JSON.parse(serializeWorkspace({ datasets: [makeDataset("a", "x")] }));
    doc.pipeline = [{ kind: "alien" }, null, {
      id: "s", kind: "ui", label: "ok", code: "qz.x()", params: {},
    }];
    doc.datasets[0].fitSpec = { model: 7 };
    const loaded = parseWorkspace(JSON.stringify(doc));
    expect(loaded.macroSteps.map((s) => s.label)).toEqual(["ok"]);
    expect(loaded.datasets[0].fitSpec).toBeUndefined();
  });
});

describe("workspace figure documents (#12)", () => {
  it("retains legacy Publication Preview FigureDocs unchanged (F2 owns promotion)", () => {
    const datasets = [makeDataset("a", "first")];
    const config = {
      xKey: null, yKeys: [0], xScale: "linear" as const, yScale: "log" as const, title: "t",
      xLabel: "", yLabel: "", style: "aps", fmt: "pdf", dpi: 300,
      overrides: { font_size: 9 }, seriesStyles: null,
    };
    const docs = [
      { id: "f1", name: "live", datasetId: "a", live: true, config },
      { id: "f2", name: "frozen", datasetId: "gone", live: false, config,
        dataSnapshot: datasets[0].data },
    ];
    const loaded = parseWorkspace(
      serializeWorkspace({ datasets, figureDocs: docs as never }),
    );
    expect(loaded.figureDocs).toHaveLength(2);
    expect(loaded.figureDocs[0].datasetId).toBe("a");
    expect(loaded.figureDocs[1].datasetId).toBeNull();
    expect(loaded.figureDocs[1].dataSnapshot).toEqual(datasets[0].data);
    expect(loaded.editableFigures).toEqual([]);
  });
});

describe("workspace pages (FIGURE_AUTHORING_WORKFLOW_PLAN F3.1)", () => {
  it("defaults to [] on a workspace saved before this field existed (no crash)", () => {
    const datasets = [makeDataset("a", "first")];
    // serializeWorkspace always writes `pages` (defaulting to []) today;
    // hand-simulate a genuinely pre-F3.1 .dwk that never had the field.
    const doc = JSON.parse(serializeWorkspace({ datasets })) as Record<string, unknown>;
    delete doc.pages;
    const loaded = parseWorkspace(JSON.stringify(doc));
    expect(loaded.pages).toEqual([]);
  });

  it("round-trips a page whose panels reference editableFigures ids", () => {
    const datasets = [makeDataset("a", "first")];
    const figure = createFigureDocument({
      id: "figure-1", name: "Loop", datasetId: "a", view: defaultPlotView(),
    });
    const page = createPageDocument({
      id: "page-1",
      name: "Figure 1",
      rows: 1,
      cols: 2,
      panels: [
        { figureId: "figure-1", label: "(i)", title: null },
        { figureId: null, label: null, title: null },
      ],
      output: {
        format: "svg", stylePreset: "aps", dpi: 600, labelFormat: "A)", labelPos: "outside",
        greyscale: true,
      },
    });
    const loaded = parseWorkspace(
      serializeWorkspace({ datasets, editableFigures: [figure], pages: [page] }),
    );
    expect(loaded.pages).toEqual([page]);
  });

  it("keeps a panel's reference to a FigureDocument id that isn't in editableFigures (fails visibly later, never silently dropped)", () => {
    const datasets = [makeDataset("a", "first")];
    const page = createPageDocument({
      id: "page-1",
      name: "Dangling",
      rows: 1,
      cols: 1,
      panels: [{ figureId: "deleted-figure", label: null, title: null }],
    });
    // No matching editableFigures entry at all — simulates reloading a
    // workspace after the referenced figure was deleted.
    const loaded = parseWorkspace(serializeWorkspace({ datasets, pages: [page] }));
    expect(loaded.pages[0].panels[0].figureId).toBe("deleted-figure");
  });

  it("drops malformed entries and skips a future schema version", () => {
    // F3.5 bumped PAGE_DOCUMENT_VERSION 1 -> 2 (the new `layout` field
    // changes render semantics) -- 2 is now CURRENT, so "future" is 3.
    const datasets = [makeDataset("a", "first")];
    const valid = createPageDocument({ id: "page-1", name: "Valid" });
    const raw = JSON.parse(serializeWorkspace({ datasets, pages: [valid] })) as Record<string, unknown>;
    raw.pages = [valid, "junk", { ...valid, id: "page-2", version: 3 }];
    const loaded = parseWorkspace(JSON.stringify(raw));
    expect(loaded.pages.map((p) => p.id)).toEqual(["page-1"]);
  });
});

describe("workspace smart folders (org #9)", () => {
  it("round-trips saved queries (additive-optional — no version bump)", () => {
    const datasets = [makeDataset("a", "first")];
    const smartFolders = [
      { id: "s1", name: "Loops", query: "tag:mvsh" },
      { id: "s2", name: "QD data", query: "format:qd" },
    ];
    const loaded = parseWorkspace(serializeWorkspace({ datasets, smartFolders }));
    expect(loaded.smartFolders).toEqual(smartFolders);
  });

  it("sanitizes malformed entries on load and defaults to [] for older docs", () => {
    const datasets = [makeDataset("a", "first")];
    const doc = JSON.parse(serializeWorkspace({ datasets })) as Record<string, unknown>;
    doc.smartFolders = [{ id: "ok", name: "Fine", query: "" }, { id: 7, name: "bad" }, "junk"];
    expect(parseWorkspace(JSON.stringify(doc)).smartFolders).toEqual([
      { id: "ok", name: "Fine", query: "" },
    ]);
    delete doc.smartFolders; // a pre-#9 v3 doc
    expect(parseWorkspace(JSON.stringify(doc)).smartFolders).toEqual([]);
  });
});

describe("workspace Collections (LIBRARY_WORKBOOK_UX_PLAN PR L, L0.48/L0.49)", () => {
  it("round-trips saved Collection queries (additive-optional — no version bump)", () => {
    const datasets = [makeDataset("a", "first")];
    const collections = [
      { id: "c1", name: "Hysteresis loops", query: "tag:mvsh" },
      { id: "c2", name: "QD data", query: "format:qd" },
    ];
    const loaded = parseWorkspace(serializeWorkspace({ datasets, collections }));
    expect(loaded.collections).toEqual(collections);
  });

  it("sanitizes malformed entries on load and defaults to [] for an older doc", () => {
    const datasets = [makeDataset("a", "first")];
    const doc = JSON.parse(serializeWorkspace({ datasets })) as Record<string, unknown>;
    doc.collections = [{ id: "ok", name: "Fine", query: "" }, { id: 7, name: "bad" }, "junk"];
    expect(parseWorkspace(JSON.stringify(doc)).collections).toEqual([
      { id: "ok", name: "Fine", query: "" },
    ]);
    delete doc.collections; // a pre-PR-L doc
    expect(parseWorkspace(JSON.stringify(doc)).collections).toEqual([]);
  });
});

describe("workspace Details columns (LIBRARY_WORKBOOK_UX_PLAN PR L slice 2)", () => {
  it("round-trips the selected Details columns (additive-optional — no version bump)", () => {
    const datasets = [makeDataset("a", "first")];
    const loaded = parseWorkspace(
      serializeWorkspace({ datasets, visibleDetailsColumns: ["type", "sample", "group"] }),
    );
    expect(loaded.visibleDetailsColumns).toEqual(["type", "sample", "group"]);
  });

  it("sanitizes an unknown column key on load and defaults to the original seven for an older doc", () => {
    const datasets = [makeDataset("a", "first")];
    const doc = JSON.parse(serializeWorkspace({ datasets })) as Record<string, unknown>;
    doc.visibleDetailsColumns = ["type", "not-a-real-column", 7, "notes"];
    expect(parseWorkspace(JSON.stringify(doc)).visibleDetailsColumns).toEqual(["type", "notes"]);
    delete doc.visibleDetailsColumns; // a pre-slice-2 doc
    expect(parseWorkspace(JSON.stringify(doc)).visibleDetailsColumns).toEqual([
      "type", "location", "dimensions", "dataType", "source", "modified", "tags",
    ]);
  });
});

describe("workspace plot windows (MULTI_PLOT_PLAN item 7 — additive-optional, no version bump)", () => {
  const win = (over: Partial<PlotWindow> = {}): PlotWindow => ({
    id: "w1",
    kind: "plot",
    title: "My Graph",
    datasetId: "a",
    geometry: { x: 10, y: 20, w: 480, h: 360 },
    z: 1,
    winState: "normal",
    view: { ...defaultPlotView(), yScale: "log", plotTitle: "restored view" },
    bg: "theme",
    linkGroup: null,
    pinned: false,
    ...over,
  });

  it("round-trips a window layout and the focused window id", () => {
    const datasets = [makeDataset("a", "first")];
    const plotWindows = [win({ id: "w1" }), win({ id: "w2", z: 2 })];
    const loaded = parseWorkspace(serializeWorkspace({ datasets, plotWindows, focusedWindowId: "w2" }));
    expect(loaded.plotWindows).toHaveLength(2);
    expect(loaded.plotWindows[0].title).toBe("My Graph");
    expect(loaded.plotWindows[0].view.yScale).toBe("log");
    expect(loaded.plotWindows[0].view.plotTitle).toBe("restored view");
    expect(loaded.plotWindows[0].document?.id).toBe("figure-w1");
    expect(loaded.focusedWindowId).toBe("w2");
  });

  it("round-trips a canonical document and restores its projections", () => {
    const datasets = [makeDataset("a", "first")];
    const document = createFigureDocument({
      id: "figure-stable",
      name: "Canonical graph",
      datasetId: "a",
      view: { ...defaultPlotView(), plotTitle: "Canonical title", yScale: "log" },
    });
    const loaded = parseWorkspace(serializeWorkspace({
      datasets,
      plotWindows: [win({ title: "stale", view: defaultPlotView(), document })],
    }));

    expect(loaded.plotWindows[0].document).toEqual(document);
    expect(loaded.plotWindows[0]).toMatchObject({
      title: "Canonical graph",
      datasetId: "a",
      view: { plotTitle: "Canonical title", yScale: "log" },
    });
  });

  // FIGURE_AUTHORING_WORKFLOW_PLAN F4.4: a facet arrangement's durable half
  // (`bindings.facetKey`, bindings-owned like `groupKey`) rides on the SAME
  // FigureDocument persistence every other binding already uses -- no new
  // .dwk schema field, no version bump. Byte-fidelity: the restored document
  // is `toEqual` the pre-save one, and the projected facade view carries the
  // binding too (`figureDocumentToPlotView`, exercised by `loaded.plotWindows[0].view`).
  it("round-trips a facet-by-column figure's durable facetKey binding byte-for-byte", () => {
    const datasets = [makeDataset("a", "first")];
    const document = createFigureDocument({
      id: "figure-facet",
      name: "Faceted graph",
      datasetId: "a",
      view: { ...defaultPlotView(), xKey: 0, yKeys: [1], stackMode: true },
      facetKey: 2,
    });
    const loaded = parseWorkspace(serializeWorkspace({
      datasets,
      plotWindows: [win({ title: "stale", view: defaultPlotView(), document })],
    }));

    expect(loaded.plotWindows[0].document).toEqual(document);
    expect(loaded.plotWindows[0].document?.bindings.facetKey).toBe(2);
    // The live-facade projection (what `store/workspaceHydration.ts`'s
    // `loadWorkspace` hydrates the focused window's singleton `facetKey`
    // field from) also survives.
    expect(loaded.plotWindows[0].view.facetKey).toBe(2);
    expect(loaded.plotWindows[0].view.stackMode).toBe(true);
  });

  it("round-trips saved editable figures separately from publication figures", () => {
    const datasets = [makeDataset("a", "first")];
    const editable = createFigureDocument({
      id: "saved-editable",
      name: "Reopen me",
      datasetId: "a",
      view: { ...defaultPlotView(), plotTitle: "Persistent" },
    });
    const serialized = serializeWorkspace({ datasets, editableFigures: [editable] });
    const raw = JSON.parse(serialized) as { editableFigures: unknown[] };
    expect(JSON.stringify(raw.editableFigures[0])).toBe(JSON.stringify(editable));
    const loaded = parseWorkspace(serialized);
    expect(loaded.editableFigures).toEqual([editable]);
    expect(loaded.figureDocs).toEqual([]);
  });

  // G5 lifecycle proof (LIBRARY_WORKBOOK_UX_PLAN PR G5) pin: P0-a's probe
  // found this seam ALREADY correct (sanitizeFigureDocument's `errorBindings`
  // reads `bindings.errors` directly off the persisted JSON — it never
  // reconstructs from `plot.view`/legacy `errKeys`), but the exact failure
  // mode this slice exists to catch (a parse path that rebuilds documents
  // from views/legacy errKeys and silently drops asymmetric/X bindings) has
  // no permanent regression pin anywhere else, so it gets one here.
  it("round-trips a figure-scoped asymmetric pair AND an X-error binding exactly, byte-for-byte (G5 lifecycle proof)", () => {
    const datasets = [makeDataset("a", "first")];
    const errors: ErrorBinding[] = [
      { channel: 1, target: 0, axis: "y", side: "+" },
      { channel: 2, target: 0, axis: "y", side: "-" },
      { channel: 3, target: -1, axis: "x", side: "both" },
    ];
    const editable = createFigureDocument({
      id: "rich-errors",
      name: "Rich errors",
      datasetId: "a",
      view: defaultPlotView(),
      errors,
    });
    const loaded = parseWorkspace(serializeWorkspace({ datasets, editableFigures: [editable] }));
    expect(loaded.editableFigures).toEqual([editable]);
    expect(loaded.editableFigures[0].bindings.errors).toEqual(errors);

    // The window-attached document path (windowDocumentPersistence.ts) is a
    // SEPARATE parse function from editableFigures' — pin it too so the two
    // can't silently drift.
    const winLoaded = parseWorkspace(serializeWorkspace({
      datasets,
      plotWindows: [{
        id: "w1", kind: "plot", title: "t", datasetId: "a",
        geometry: { x: 0, y: 0, w: 400, h: 300 }, z: 1, winState: "normal",
        view: defaultPlotView(), bg: "theme", linkGroup: null, pinned: false,
        document: editable,
      }],
    }));
    expect(winLoaded.plotWindows[0].document?.bindings.errors).toEqual(errors);
  });

  it("migrates v1 editable documents to v2 without inventing publication state", () => {
    const editable = createFigureDocument({ id: "v1", name: "V1", datasetId: "a", view: defaultPlotView() });
    const raw = JSON.parse(serializeWorkspace({ datasets: [makeDataset("a", "first")], editableFigures: [editable] })) as Record<string, unknown>;
    const v1 = { ...editable, version: 1 } as Record<string, unknown>;
    delete v1.publication;
    raw.editableFigures = [v1];
    const loaded = parseWorkspace(JSON.stringify(raw));
    expect(loaded.editableFigures[0]).toMatchObject({ id: "v1", version: 2 });
    expect(loaded.editableFigures[0]).not.toHaveProperty("publication");
    expect(serializeWorkspace(loaded)).toContain('"version": 2');
  });

  it("isolates future editable and window documents while preserving valid siblings", () => {
    const datasets = [makeDataset("a", "first")];
    const raw = JSON.parse(serializeWorkspace({ datasets, plotWindows: [
      win({ id: "future-window", document: {
        ...createFigureDocument({ id: "future-window-doc", name: "Future", datasetId: "a", view: defaultPlotView() }),
        version: 3,
      } as never }),
      win({ id: "valid-window", document: createFigureDocument({
        id: "valid-window-doc", name: "Valid", datasetId: "a", view: defaultPlotView(),
      }) }),
    ] })) as Record<string, unknown>;
    raw.editableFigures = [
      createFigureDocument({ id: "valid-editable", name: "Valid", datasetId: "a", view: defaultPlotView() }),
      { ...createFigureDocument({ id: "future-editable", name: "Future", datasetId: "a", view: defaultPlotView() }), version: 3 },
    ];

    const loaded = parseWorkspace(JSON.stringify(raw));

    expect(loaded.editableFigures.map((document) => document.id)).toEqual(["valid-editable"]);
    expect(loaded.plotWindows.map((entry) => entry.document?.id)).toEqual(["figure-future-window", "valid-window-doc"]);
    expect(loaded.migrationWarnings).toEqual([
      'skipped saved FigureDocument "future-editable" with unsupported version 3',
      'plot window "future-window" uses unsupported FigureDocument version 3; restored its legacy PlotView projection',
    ]);
    const savedAgain = serializeWorkspace(loaded);
    expect(savedAgain).not.toContain("migrationWarnings");
    expect(savedAgain).not.toContain("future-editable");
  });

  it("round-trips every numeric identity in frozen canonical snapshots, including window documents", () => {
    const frozen = createFigureDocument({
      id: "frozen", name: "Frozen", datasetId: null, view: defaultPlotView(),
      data: {
        mode: "frozen",
        snapshot: {
          time: [Number.NaN, Infinity, -Infinity, -0],
          values: [
            [Number.NaN],
            [Infinity],
            [-Infinity],
            [-0],
          ],
          labels: ["y"],
          units: [""],
          metadata: {},
        },
      },
    });
    const loaded = parseWorkspace(serializeWorkspace({
      datasets: [makeDataset("a", "first")],
      editableFigures: [frozen],
      plotWindows: [win({ document: frozen, datasetId: null })],
    }));
    for (const snapshot of [
      loaded.editableFigures[0].data.snapshot!,
      loaded.plotWindows[0].document!.data.snapshot!,
    ]) {
      expectSpecialNumbers(snapshot.time);
      expectSpecialNumbers(snapshot.values.map((row) => row[0]));
    }
  });

  it("clamps a window's dangling dataset ref to null (never drops the window itself)", () => {
    const datasets = [makeDataset("a", "first")];
    const loaded = parseWorkspace(
      serializeWorkspace({ datasets, plotWindows: [win({ id: "w1", datasetId: "gone" })], focusedWindowId: "w1" }),
    );
    expect(loaded.plotWindows).toHaveLength(1);
    expect(loaded.plotWindows[0].datasetId).toBeNull();
  });

  it("clamps a focusedWindowId that doesn't match any surviving window to null", () => {
    const datasets = [makeDataset("a", "first")];
    const doc = JSON.parse(
      serializeWorkspace({ datasets, plotWindows: [win({ id: "w1" })], focusedWindowId: "w1" }),
    ) as Record<string, unknown>;
    doc.focusedWindowId = "ghost";
    expect(parseWorkspace(JSON.stringify(doc)).focusedWindowId).toBeNull();
  });

  it("defaults to an empty layout + null focus for a pre-item-7 doc (no plotWindows field)", () => {
    const datasets = [makeDataset("a", "first")];
    const loaded = parseWorkspace(serializeWorkspace({ datasets }));
    expect(loaded.plotWindows).toEqual([]);
    expect(loaded.focusedWindowId).toBeNull();
  });

  it("drops a malformed window entry without throwing", () => {
    const datasets = [makeDataset("a", "first")];
    const doc = JSON.parse(
      serializeWorkspace({ datasets, plotWindows: [win({ id: "w1" })], focusedWindowId: "w1" }),
    ) as Record<string, unknown>;
    doc.plotWindows = [win({ id: "w1" }), { id: "bad" }, null, "nope"];
    expect(parseWorkspace(JSON.stringify(doc)).plotWindows).toHaveLength(1);
  });

  it("round-trips a window's linkGroup and defaults it to null for a pre-item-13 doc (item 13)", () => {
    const datasets = [makeDataset("a", "first")];
    const loaded = parseWorkspace(
      serializeWorkspace({
        datasets,
        plotWindows: [win({ id: "w1", linkGroup: 2 }), win({ id: "w2" })],
        focusedWindowId: "w1",
      }),
    );
    expect(loaded.plotWindows[0].linkGroup).toBe(2);
    expect(loaded.plotWindows[1].linkGroup).toBeNull();

    // A doc saved before item 13 has no linkGroup field at all — loads unlinked.
    const doc = JSON.parse(
      serializeWorkspace({ datasets, plotWindows: [win({ id: "w1" })], focusedWindowId: "w1" }),
    ) as Record<string, unknown>;
    (doc.plotWindows as Record<string, unknown>[]).forEach((w) => delete w.linkGroup);
    expect(parseWorkspace(JSON.stringify(doc)).plotWindows[0].linkGroup).toBeNull();
  });

  it("round-trips a kind:'snapshot' window with its frozen bundle (item 11)", () => {
    const datasets = [makeDataset("a", "first")];
    const snapshot: FrozenPlotBundle = {
      payload: {
        data: [
          [0, 1],
          [10, null],
        ] as FrozenPlotBundle["payload"]["data"],
        series: [{ label: "m", unit: "emu" }],
        xLabel: "t",
        xUnit: "s",
      },
      styleList: [{ color: "#ff0000" }, null],
      labelList: ["moment", null],
      errorBars: [[1, [0.1, null]]],
      plotted: [0],
      colorByColumns: [],
      hidden: [false],
    };
    const plotWindows = [
      win({ id: "w1" }),
      win({ id: "s1", kind: "snapshot", datasetId: null, title: "Snapshot — first", snapshot }),
    ];
    const loaded = parseWorkspace(serializeWorkspace({ datasets, plotWindows, focusedWindowId: "w1" }));
    expect(loaded.plotWindows).toHaveLength(2);
    const s1 = loaded.plotWindows.find((w) => w.id === "s1")!;
    expect(s1.kind).toBe("snapshot");
    expect(s1.snapshot).toEqual(snapshot);
    expect(s1.datasetId).toBeNull();
  });

  it("round-trips NaN, ±Infinity, and -0 across every static-window numeric array", () => {
    const special = [Number.NaN, Infinity, -Infinity, -0, null];
    const snapshot: FrozenPlotBundle = {
      payload: {
        data: [special, [...special]] as FrozenPlotBundle["payload"]["data"],
        series: [{ label: "m", unit: "emu" }],
        xLabel: "t",
        xUnit: "s",
      },
      styleList: null,
      labelList: null,
      errorBars: [[1, [...special]]],
      plotted: [0],
      colorByColumns: [[1, {
        channel: 2,
        z: [...special],
        colormap: "viridis",
        lo: 0,
        hi: 1,
      }]],
      hidden: null,
    };
    const loaded = parseWorkspace(serializeWorkspace({
      datasets: [makeDataset("a", "first")],
      plotWindows: [win({ id: "s1", kind: "snapshot", datasetId: null, snapshot })],
    }));
    const restored = loaded.plotWindows[0].snapshot!;

    expectSpecialNumbers(restored.payload.data[0] as (number | null)[]);
    expect(restored.payload.data[0][4]).toBeNull();
    expectSpecialNumbers(restored.errorBars[0][1]);
    expect(restored.errorBars[0][1][4]).toBeNull();
    expectSpecialNumbers(restored.colorByColumns[0][1].z);
    expect(restored.colorByColumns[0][1].z[4]).toBeNull();
  });

  it("clamps a focusedWindowId pointing at a snapshot window to null (item 11 — snapshots never hold focus)", () => {
    const datasets = [makeDataset("a", "first")];
    const snapshot: FrozenPlotBundle = {
      payload: {
        data: [[0], [1]] as FrozenPlotBundle["payload"]["data"],
        series: [{ label: "m", unit: "" }],
        xLabel: "x",
        xUnit: "",
      },
      styleList: null,
      labelList: null,
      errorBars: [],
      plotted: [],
      colorByColumns: [],
      hidden: null,
    };
    const plotWindows = [
      win({ id: "w1" }),
      win({ id: "s1", kind: "snapshot", datasetId: null, snapshot }),
    ];
    const loaded = parseWorkspace(serializeWorkspace({ datasets, plotWindows, focusedWindowId: "s1" }));
    expect(loaded.focusedWindowId).toBeNull(); // the store's load path falls back to a plot window
  });

  it("drops a snapshot window whose frozen bundle is missing/malformed — plot siblings survive", () => {
    const datasets = [makeDataset("a", "first")];
    const doc = JSON.parse(
      serializeWorkspace({ datasets, plotWindows: [win({ id: "w1" })], focusedWindowId: "w1" }),
    ) as Record<string, unknown>;
    doc.plotWindows = [win({ id: "w1" }), win({ id: "s1", kind: "snapshot" })]; // no bundle
    expect(parseWorkspace(JSON.stringify(doc)).plotWindows.map((w) => w.id)).toEqual(["w1"]);
  });

  it("round-trips the per-window pin flag; a pre-item-14 doc defaults it to false", () => {
    const datasets = [makeDataset("a", "first")];
    const loaded = parseWorkspace(
      serializeWorkspace({
        datasets,
        plotWindows: [win({ id: "w1", pinned: true }), win({ id: "w2" })],
        focusedWindowId: "w1",
      }),
    );
    expect(loaded.plotWindows.map((w) => w.pinned)).toEqual([true, false]);

    // A doc saved before item 14 has no `pinned` field at all → false.
    const doc = JSON.parse(
      serializeWorkspace({ datasets, plotWindows: [win({ id: "w1" })], focusedWindowId: "w1" }),
    ) as { plotWindows: Record<string, unknown>[] };
    delete doc.plotWindows[0].pinned;
    expect(parseWorkspace(JSON.stringify(doc)).plotWindows[0].pinned).toBe(false);
  });

  it("round-trips worksheet/map document windows with their LIVE dataset binding (item 17)", () => {
    const datasets = [makeDataset("a", "first")];
    const plotWindows = [
      win({ id: "w1" }),
      win({ id: "ws1", kind: "worksheet", title: "first" }),
      win({ id: "m1", kind: "map", title: "first (2)" }),
    ];
    const loaded = parseWorkspace(serializeWorkspace({ datasets, plotWindows, focusedWindowId: "w1" }));
    expect(loaded.plotWindows.map((w) => w.kind)).toEqual(["plot", "worksheet", "map"]);
    // Live documents keep their binding (unlike snapshots) — and a dead ref
    // clamps to null instead of dropping the window (decision #4).
    expect(loaded.plotWindows.map((w) => w.datasetId)).toEqual(["a", "a", "a"]);
    const dead = parseWorkspace(
      serializeWorkspace({
        datasets,
        plotWindows: [win({ id: "w1" }), win({ id: "ws1", kind: "worksheet", datasetId: "gone" })],
        focusedWindowId: "w1",
      }),
    );
    expect(dead.plotWindows[1].datasetId).toBeNull();
  });

  it("clamps a focusedWindowId pointing at a document window to null (item 17 — only plot windows hold focus)", () => {
    const datasets = [makeDataset("a", "first")];
    const plotWindows = [win({ id: "w1" }), win({ id: "ws1", kind: "worksheet" })];
    const loaded = parseWorkspace(serializeWorkspace({ datasets, plotWindows, focusedWindowId: "ws1" }));
    expect(loaded.focusedWindowId).toBeNull(); // the store's load path falls back to a plot window
  });
});

describe("workspace ToolWindow layout persistence (GUI_INTERACTION_PLAN #10)", () => {
  const VIEWPORT = { width: 1200, height: 800 };

  it("round-trips a well-formed layout map unchanged", () => {
    const datasets = [makeDataset("a", "first")];
    const toolWindowLayout = {
      baseline: { x: 200, y: 150, width: 320, height: null, collapsed: false },
      curvefit: { x: 400, y: 100, width: 340, height: 500, collapsed: true },
    };
    const loaded = parseWorkspace(serializeWorkspace({ datasets, toolWindowLayout }), VIEWPORT);
    expect(loaded.toolWindowLayout).toEqual(toolWindowLayout);
  });

  it("defaults to an empty layout for a legacy doc with no toolWindowLayout field (back-compat)", () => {
    const datasets = [makeDataset("a", "first")];
    const loaded = parseWorkspace(serializeWorkspace({ datasets }), VIEWPORT);
    expect(loaded.toolWindowLayout).toEqual({});
  });

  it("clamps a restored position to the CURRENT viewport (saved on a big monitor, opened on a laptop)", () => {
    const datasets = [makeDataset("a", "first")];
    const toolWindowLayout = {
      peaks: { x: 3000, y: 2000, width: 360, height: null, collapsed: false },
    };
    const laptop = { width: 1024, height: 768 };
    const loaded = parseWorkspace(serializeWorkspace({ datasets, toolWindowLayout }), laptop);
    expect(loaded.toolWindowLayout.peaks.x).toBe(laptop.width - 360);
    expect(loaded.toolWindowLayout.peaks.y).toBeLessThanOrEqual(laptop.height);
  });

  it("drops a malformed entry without throwing or dropping the rest of the doc", () => {
    const datasets = [makeDataset("a", "first")];
    const doc = JSON.parse(
      serializeWorkspace({
        datasets,
        toolWindowLayout: { good: { x: 1, y: 1, width: 300, height: null, collapsed: false } },
      }),
    ) as Record<string, unknown>;
    doc.toolWindowLayout = { good: (doc.toolWindowLayout as Record<string, unknown>).good, bad: "nope" };
    const loaded = parseWorkspace(JSON.stringify(doc), VIEWPORT);
    expect(Object.keys(loaded.toolWindowLayout)).toEqual(["good"]);
  });

  it("never throws on a hand-edited non-object toolWindowLayout", () => {
    const datasets = [makeDataset("a", "first")];
    const doc = JSON.parse(serializeWorkspace({ datasets })) as Record<string, unknown>;
    doc.toolWindowLayout = "not an object";
    expect(parseWorkspace(JSON.stringify(doc), VIEWPORT).toolWindowLayout).toEqual({});
  });
});

describe("workspace saved-PlotSpec persistence (GUI_INTERACTION_PLAN #11)", () => {
  const specA: PlotSpec = {
    version: 1,
    zones: {
      x: { datasetId: "a", channel: -1 },
      y: [{ datasetId: "a", channel: 0 }],
      group: null,
      facet: null,
      yErr: [],
      xErr: null,
    },
    mark: "line",
  };
  const savedA: SavedPlotSpec = {
    id: "pspec-1",
    name: "My graph",
    createdAt: "2026-01-01T00:00:00.000Z",
    modifiedAt: "2026-01-02T00:00:00.000Z",
    spec: specA,
  };

  it("round-trips a well-formed saved-spec list unchanged", () => {
    const datasets = [makeDataset("a", "first")];
    const loaded = parseWorkspace(serializeWorkspace({ datasets, savedPlotSpecs: [savedA] }));
    expect(loaded.savedPlotSpecs).toEqual([savedA]);
  });

  it("round-trips a v2 saved spec (display + axes blocks) unchanged (GUI_INTERACTION #12 Slice 2)", () => {
    const specV2: PlotSpec = {
      version: 2,
      zones: {
        x: { datasetId: "a", channel: -1 },
        y: [{ datasetId: "a", channel: 0 }],
        group: null,
        facet: null,
        yErr: [],
        xErr: null,
      },
      mark: "scatter",
      display: { series: { 0: { color: "#ff8800", width: 2 } } },
      axes: { x: { label: "Field", lim: [0, 10] }, title: "My graph" },
    };
    const savedV2: SavedPlotSpec = {
      id: "pspec-2",
      name: "V2 graph",
      createdAt: "2026-07-18T00:00:00.000Z",
      modifiedAt: "2026-07-18T00:00:00.000Z",
      spec: specV2,
    };
    const datasets = [makeDataset("a", "first")];
    const loaded = parseWorkspace(serializeWorkspace({ datasets, savedPlotSpecs: [savedA, savedV2] }));
    expect(loaded.savedPlotSpecs).toEqual([savedA, savedV2]);
  });

  it("round-trips a saved spec's P1.4 Color/Symbol/Label encodings unchanged, still version 1", () => {
    const encoded: SavedPlotSpec = {
      ...savedA,
      id: "pspec-enc",
      spec: {
        ...specA,
        zones: {
          ...specA.zones,
          color: { datasetId: "a", channel: 0 },
          symbol: { datasetId: "a", channel: 0 },
          label: { datasetId: "a", channel: 0 },
        },
      },
    };
    const datasets = [makeDataset("a", "first")];
    const loaded = parseWorkspace(serializeWorkspace({ datasets, savedPlotSpecs: [savedA, encoded] }));
    expect(loaded.savedPlotSpecs).toEqual([savedA, encoded]);
    expect(loaded.savedPlotSpecs[1].spec.version).toBe(1);
  });

  it("defaults to an empty list for a legacy doc with no savedPlotSpecs field (back-compat)", () => {
    const datasets = [makeDataset("a", "first")];
    const loaded = parseWorkspace(serializeWorkspace({ datasets }));
    expect(loaded.savedPlotSpecs).toEqual([]);
  });

  it("drops a malformed entry without throwing or dropping the rest of the doc", () => {
    const doc = JSON.parse(
      serializeWorkspace({ datasets: [makeDataset("a", "first")], savedPlotSpecs: [savedA] }),
    ) as Record<string, unknown>;
    doc.savedPlotSpecs = [
      (doc.savedPlotSpecs as unknown[])[0],
      { id: "bad" }, // missing name/createdAt/modifiedAt/spec
      { id: "bad2", name: "n", createdAt: "x", modifiedAt: "y", spec: { version: 99 } }, // bad spec
    ];
    const loaded = parseWorkspace(JSON.stringify(doc));
    expect(loaded.savedPlotSpecs).toHaveLength(1);
    expect(loaded.savedPlotSpecs[0].id).toBe("pspec-1");
  });

  it("never throws on a hand-edited non-array savedPlotSpecs", () => {
    const doc = JSON.parse(serializeWorkspace({ datasets: [makeDataset("a", "first")] })) as Record<
      string,
      unknown
    >;
    doc.savedPlotSpecs = "not an array";
    expect(parseWorkspace(JSON.stringify(doc)).savedPlotSpecs).toEqual([]);
  });

  it("normalizes a malformed inner spec to an empty spec rather than dropping the entry", () => {
    // validatePlotSpec tolerates a partial spec (drops bad refs) — only a
    // structurally-impossible `spec` (not an object at all) drops the entry.
    const withPartialSpec: SavedPlotSpec = {
      ...savedA,
      spec: { version: 1, zones: {}, mark: "bogus" } as unknown as PlotSpec,
    };
    const loaded = parseWorkspace(
      serializeWorkspace({ datasets: [makeDataset("a", "first")], savedPlotSpecs: [withPartialSpec] }),
    );
    expect(loaded.savedPlotSpecs).toHaveLength(1);
    expect(loaded.savedPlotSpecs[0].spec).toEqual(emptySpec());
  });
});

describe("workspace Quick Plot template persistence (LIBRARY_WORKBOOK_UX_PLAN PR H)", () => {
  const templateA: QuickPlotTemplate = {
    id: "qpt-1",
    name: "My Template",
    createdAt: "2026-08-17T00:00:00.000Z",
    modifiedAt: "2026-08-17T00:00:00.000Z",
    scope: { kind: "schema" },
    technique: "magnetometry.mvsh",
    signature: {
      channels: [
        { label: "a", unit: "emu", errorRole: "value" },
        { label: "b", unit: "oe", errorRole: "value" },
      ],
    },
    mapping: { xKey: null, yKeys: [0], errorBindings: [], ignoredKeys: [1] },
    style: "line",
    labels: { 0: "A" },
  };

  it("round-trips a well-formed template list byte-exact", () => {
    const datasets = [makeDataset("a", "first")];
    const serialized = serializeWorkspace({ datasets, quickPlotTemplates: [templateA] });
    const loaded = parseWorkspace(serialized);
    expect(loaded.quickPlotTemplates).toEqual([templateA]);
    // Byte-exact re-serialization of the templates field itself (the doc's
    // `savedAt` is a fresh timestamp each call, so compare the field in
    // isolation rather than the whole document).
    const reserialized = JSON.parse(serializeWorkspace({ datasets, quickPlotTemplates: loaded.quickPlotTemplates })) as {
      quickPlotTemplates: unknown;
    };
    const original = JSON.parse(serialized) as { quickPlotTemplates: unknown };
    expect(JSON.stringify(reserialized.quickPlotTemplates)).toBe(JSON.stringify(original.quickPlotTemplates));
  });

  it("round-trips a workbook-scoped template whose workbook is live", () => {
    const scoped: QuickPlotTemplate = { ...templateA, id: "qpt-2", scope: { kind: "workbook", workbookId: "wb-1" } };
    const datasets = [makeDataset("a", "first")];
    const workbooks: WorkbookNode[] = [{ id: "wb-1", name: "WB" }];
    const loaded = parseWorkspace(serializeWorkspace({ datasets, workbooks, quickPlotTemplates: [scoped] }));
    expect(loaded.quickPlotTemplates).toEqual([scoped]);
  });

  // Review-round P2 (the orphan bug): a workbook-scoped template whose
  // workbook does NOT exist in the loaded doc is DANGLING, not merely
  // memberless -- sanitized out at load time (the E2 aliveness pattern),
  // like parseWorkbookLastChild already does for its own workbook-keyed field.
  it("drops a workbook-scoped template whose workbookId names no live workbook (load-time aliveness)", () => {
    const scoped: QuickPlotTemplate = { ...templateA, id: "qpt-orphan", scope: { kind: "workbook", workbookId: "wb-nonexistent" } };
    const datasets = [makeDataset("a", "first")];
    // No `workbooks` field at all -- "wb-nonexistent" names nothing.
    const loaded = parseWorkspace(serializeWorkspace({ datasets, quickPlotTemplates: [scoped] }));
    expect(loaded.quickPlotTemplates).toEqual([]);
  });

  it("keeps a workbook-scoped template whose workbook is live but currently has no worksheet members", () => {
    // Memberless-but-ALIVE must survive load — only a genuinely gone
    // workbook is pruned. The workbook here has no dataset pointing at it.
    const scoped: QuickPlotTemplate = { ...templateA, id: "qpt-memberless", scope: { kind: "workbook", workbookId: "wb-1" } };
    const datasets = [makeDataset("a", "first")]; // unrelated to wb-1
    const workbooks: WorkbookNode[] = [{ id: "wb-1", name: "Empty WB" }];
    const loaded = parseWorkspace(serializeWorkspace({ datasets, workbooks, quickPlotTemplates: [scoped] }));
    expect(loaded.quickPlotTemplates).toEqual([scoped]);
  });

  it("defaults to an empty list for a legacy doc with no quickPlotTemplates field (back-compat)", () => {
    const datasets = [makeDataset("a", "first")];
    const loaded = parseWorkspace(serializeWorkspace({ datasets }));
    expect(loaded.quickPlotTemplates).toEqual([]);
  });

  it("drops a corrupt template entry without throwing or dropping the rest of the doc (never throws on load)", () => {
    const doc = JSON.parse(
      serializeWorkspace({ datasets: [makeDataset("a", "first")], quickPlotTemplates: [templateA] }),
    ) as Record<string, unknown>;
    doc.quickPlotTemplates = [
      (doc.quickPlotTemplates as unknown[])[0],
      { id: "bad" }, // missing everything else
      { ...templateA, id: "bad2", mapping: { xKey: 0, yKeys: "not-an-array" } }, // corrupt nested mapping
    ];
    expect(() => parseWorkspace(JSON.stringify(doc))).not.toThrow();
    const loaded = parseWorkspace(JSON.stringify(doc));
    expect(loaded.quickPlotTemplates).toHaveLength(1);
    expect(loaded.quickPlotTemplates[0].id).toBe("qpt-1");
  });

  it("never throws on a hand-edited non-array quickPlotTemplates", () => {
    const doc = JSON.parse(serializeWorkspace({ datasets: [makeDataset("a", "first")] })) as Record<
      string,
      unknown
    >;
    doc.quickPlotTemplates = "not an array";
    expect(parseWorkspace(JSON.stringify(doc)).quickPlotTemplates).toEqual([]);
  });
});

describe("workspace saved-ROI persistence (RSM_CUTS_PLAN item 13)", () => {
  const savedRect: RoiDef = {
    id: "roi-1",
    name: "Film peak box",
    kind: "rect",
    rect: { space: "q", x0: -0.1, x1: 0.1, y0: 4.7, y1: 4.9 },
  };
  const savedRuler: RoiDef = {
    id: "roi-2",
    name: "Radial cut — substrate",
    kind: "ruler",
    ruler: { space: "q", cx: 0, cy: 4.8, angle: 88, length: 0.6, width: 0.02 },
  };
  const savedSector: RoiDef = {
    id: "roi-3",
    name: "Full annulus",
    kind: "sector",
    sector: { qMin: 4.5, qMax: 5.0, phiMin: 0, phiMax: 360 },
  };

  it("round-trips a mix of rect/ruler/sector saved ROIs exactly", () => {
    const datasets = [makeDataset("a", "first")];
    const loaded = parseWorkspace(
      serializeWorkspace({ datasets, savedRois: [savedRect, savedRuler, savedSector] }),
    );
    expect(loaded.savedRois).toEqual([savedRect, savedRuler, savedSector]);
  });

  it("round-trips a saved polygon and writes the file as v9, which the releases that drop the kind refuse", () => {
    const savedPolygon: RoiDef = {
      id: "roi-4",
      name: "Domain outline",
      kind: "polygon",
      polygon: { space: "angular", points: [[30, 15], [34, 15], [32, 18]] },
    };
    const text = serializeWorkspace({ datasets: [makeDataset("a", "first")], savedRois: [savedRect, savedPolygon] });
    expect(JSON.parse(text).version).toBe(9);
    expect(parseWorkspace(text).savedRois).toEqual([savedRect, savedPolygon]);
    // Without the polygon the file keeps its older, widely readable version.
    expect(JSON.parse(serializeWorkspace({ datasets: [makeDataset("a", "first")], savedRois: [savedRect] })).version).toBeLessThan(9);
  });

  it("defaults to an empty list for a legacy doc with no savedRois field (back-compat)", () => {
    const datasets = [makeDataset("a", "first")];
    const loaded = parseWorkspace(serializeWorkspace({ datasets }));
    expect(loaded.savedRois).toEqual([]);
  });

  it("drops a malformed entry without throwing or dropping the rest of the doc, and warns", () => {
    const doc = JSON.parse(
      serializeWorkspace({ datasets: [makeDataset("a", "first")], savedRois: [savedRect] }),
    ) as Record<string, unknown>;
    doc.savedRois = [
      (doc.savedRois as unknown[])[0],
      { id: "bad" }, // missing name/kind entirely
      { id: "bad2", name: "n", kind: "rect", rect: { space: "q", x0: 1 } }, // incomplete rect
      { id: "bad3", name: "n", kind: "ruler", ruler: { space: "bogus", cx: 0, cy: 0, angle: 0, length: 1, width: 1 } }, // bad space
      { id: "bad4", name: "n", kind: "sector", sector: { qMin: 1, qMax: NaN, phiMin: 0, phiMax: 10 } }, // non-finite
    ];
    const loaded = parseWorkspace(JSON.stringify(doc));
    expect(loaded.savedRois).toEqual([savedRect]);
    // "bad" (no id/name at all) drops silently — nothing nameable to warn
    // about, same degrade as every other structurally-impossible entry in
    // this module. The other three all have a name and warn by it.
    expect(loaded.migrationWarnings.length).toBe(3);
  });

  it("never throws on a hand-edited non-array savedRois", () => {
    const doc = JSON.parse(serializeWorkspace({ datasets: [makeDataset("a", "first")] })) as Record<
      string,
      unknown
    >;
    doc.savedRois = "not an array";
    expect(parseWorkspace(JSON.stringify(doc)).savedRois).toEqual([]);
  });

  it("does not restore the working mapRoi/mapRuler — only named savedRois round-trip", () => {
    // WorkspaceState carries no mapRoi/mapRuler field at all (see workspace.ts's
    // doc); this asserts the doc a real save produces has nothing to restore
    // one from, byte for byte.
    const doc = JSON.parse(
      serializeWorkspace({ datasets: [makeDataset("a", "first")], savedRois: [savedRect] }),
    ) as Record<string, unknown>;
    expect(doc.mapRoi).toBeUndefined();
    expect(doc.mapRuler).toBeUndefined();
  });
});

describe("workspace per-technique view memory (PLOT_WORKFLOW_PLAN item 5)", () => {
  const memory = {
    "xrd.powder": {
      xKey: 0,
      yKeys: [1],
      yScale: "log" as const,
      xScale: "linear" as const,
      seriesStyles: { 1: { color: "red" } },
      seriesLabels: {},
      seriesOrder: null,
      errKeys: {},
      hiddenChannels: [],
      labels: { 0: "2theta", 1: "Intensity" },
    },
  };

  it("round-trips a populated memory map unchanged", () => {
    const datasets = [makeDataset("a", "first")];
    const loaded = parseWorkspace(serializeWorkspace({ datasets, techniqueViewMemory: memory }));
    expect(loaded.techniqueViewMemory).toEqual(memory);
  });

  it("a legacy workspace with no techniqueViewMemory field loads unchanged, defaulting to {}", () => {
    // Serialize an OLD-shaped doc by stripping the field after the fact —
    // simulates a .dwk written before item 5 ever existed.
    const doc = JSON.parse(
      serializeWorkspace({ datasets: [makeDataset("a", "first")] }),
    ) as Record<string, unknown>;
    delete doc.techniqueViewMemory;
    const loaded = parseWorkspace(JSON.stringify(doc));
    expect(loaded.techniqueViewMemory).toEqual({});
    expect(loaded.datasets).toHaveLength(1); // the rest of the doc is unaffected
  });

  it("never throws on a hand-edited non-object techniqueViewMemory", () => {
    const doc = JSON.parse(serializeWorkspace({ datasets: [makeDataset("a", "first")] })) as Record<
      string,
      unknown
    >;
    doc.techniqueViewMemory = "not an object";
    expect(parseWorkspace(JSON.stringify(doc)).techniqueViewMemory).toEqual({});
  });

  it("drops a 'generic' entry and an unrecognized technique key on load", () => {
    const doc = JSON.parse(
      serializeWorkspace({ datasets: [makeDataset("a", "first")], techniqueViewMemory: memory }),
    ) as Record<string, unknown>;
    (doc.techniqueViewMemory as Record<string, unknown>).generic = memory["xrd.powder"];
    (doc.techniqueViewMemory as Record<string, unknown>)["some.future.tag"] = memory["xrd.powder"];
    const loaded = parseWorkspace(JSON.stringify(doc));
    expect(Object.keys(loaded.techniqueViewMemory)).toEqual(["xrd.powder"]);
  });
});

// mergeWorkspace's own tests moved to lib/workspaceMerge.test.ts alongside its
// RSM_CUTS_PLAN item 13 extraction out of this module.

describe("error roles survive save/reapply (MAIN #33)", () => {
  // Typed rather than `unknown`: the helper builds a real Dataset, and an
  // `unknown` role list widens to {} and fails the BUILD while the test run
  // stays green — the same trap as the HomeScreen mock.
  const ds = (labels: string[], errorRoles?: ErrorBinding[]) => ({
    id: "d1",
    name: "r.dat",
    data: {
      time: [0, 1],
      values: [labels.map(() => 1), labels.map(() => 2)],
      labels,
      units: labels.map(() => ""),
      metadata: {},
    },
    ...(errorRoles ? { errorRoles } : {}),
  });

  it("round-trips a binding through .dwk", () => {
    const roles: ErrorBinding[] = [{ channel: 1, target: 0, axis: "y", side: "both" }];
    const out = parseWorkspace(serializeWorkspace({ datasets: [ds(["R", "dR"], roles)] }));
    expect(out.datasets[0].errorRoles).toEqual(roles);
  });

  it("round-trips an ASYMMETRIC pair and an X-error binding", () => {
    const roles: ErrorBinding[] = [
      { channel: 1, target: 0, axis: "y", side: "+" },
      { channel: 2, target: 0, axis: "y", side: "-" },
      { channel: 3, target: -1, axis: "x", side: "both" },
    ];
    const out = parseWorkspace(
      serializeWorkspace({ datasets: [ds(["M", "u", "l", "xe"], roles)] }),
    );
    expect(out.datasets[0].errorRoles).toEqual(roles);
  });

  it("DROPS a binding that points past the current channel count", () => {
    // A template reapplied to a differently-shaped source must not bind error
    // bars to whatever column now happens to sit at that index. O1 note: a
    // non-empty SAVED array invalidated down to nothing here must stay
    // `undefined`, not get promoted to the O1 "[]" marker below -- discarded
    // stale data is not the same thing as a deliberate "designations
    // checked, no error columns".
    const roles: ErrorBinding[] = [{ channel: 9, target: 0, axis: "y", side: "both" }];
    const out = parseWorkspace(serializeWorkspace({ datasets: [ds(["R", "dR"], roles)] }));
    expect(out.datasets[0].errorRoles).toBeUndefined();
  });

  it("round-trips import provenance", () => {
    const d = { ...ds(["T", "M"]), importedAt: "2026-07-25T12:00:00.000Z" };
    const out = parseWorkspace(serializeWorkspace({ datasets: [d] }));
    expect(out.datasets[0].importedAt).toBe("2026-07-25T12:00:00.000Z");
  });

  it("adds nothing for a dataset with no roles", () => {
    const out = parseWorkspace(serializeWorkspace({ datasets: [ds(["T", "M"])] }));
    expect(out.datasets[0].errorRoles).toBeUndefined();
  });

  // O1 (round 6, provenance-disclosure lane): an Origin book whose
  // designations were checked and found to hold zero error columns
  // (lib/originBookRoles.ts) stamps `errorRoles: []` -- meaningful, not
  // absent -- and that distinction must survive a save + reload, or a
  // reloaded dataset would silently start re-guessing Depth-style columns
  // as errors again through the five `dataset.errorRoles ??
  // inferErrorBindings(...)` readers elsewhere.
  it("O1: an explicit EMPTY errorRoles array round-trips as [], not dropped", () => {
    const out = parseWorkspace(serializeWorkspace({ datasets: [ds(["Refl", "Depth"], [])] }));
    expect(out.datasets[0].errorRoles).toEqual([]);
  });

  // The other half of the same guarantee: a genuinely absent field (never
  // set at all -- every .dwk written before this change, or a plain
  // non-Origin import) must NOT be promoted to `[]` on save, and stays
  // `undefined` on reload -- same as "adds nothing for a dataset with no
  // roles" above, restated here to sit next to its `[]` counterpart.
  it("O1: a genuinely absent errorRoles field stays absent, not promoted to []", () => {
    const raw = JSON.parse(serializeWorkspace({ datasets: [ds(["T", "M"])] }));
    expect("errorRoles" in raw.datasets[0]).toBe(false);
    const out = parseWorkspace(serializeWorkspace({ datasets: [ds(["T", "M"])] }));
    expect(out.datasets[0].errorRoles).toBeUndefined();
  });

  // BUGS_AND_ISSUES BUG-001, automated-test checklist item 5: the EXACT role
  // shape the NCNR reductus `.refl` parser declares
  // (`quantized.io.ncnr._refl_role_metadata`) -- symmetric Y error on the
  // measured intensity, symmetric X error on the Q axis -- survives a save
  // and reopen. `sanitizeBindings` runs on this reload path
  // (`lib/workspaceDatasetParse.ts`), so this also pins that the validator
  // does not reject a legitimate `target: -1` binding.
  it("BUG-001: an NCNR .refl's declared Y+X roles round-trip through a workspace save/reopen", () => {
    const roles: ErrorBinding[] = [
      { channel: 1, target: 0, axis: "y", side: "both" }, // uncertainty -> Intensity
      { channel: 2, target: -1, axis: "x", side: "both" }, // resolution -> Q axis
    ];
    const out = parseWorkspace(
      serializeWorkspace({ datasets: [ds(["Intensity", "uncertainty", "resolution"], roles)] }),
    );
    expect(out.datasets[0].errorRoles).toEqual(roles);
  });
});

describe("workspace session restoration (LIBRARY_WORKBOOK_UX_PLAN PR E2)", () => {
  const winFor = (over: Partial<PlotWindow> = {}): PlotWindow => ({
    id: "w1",
    kind: "plot",
    title: "Graph",
    datasetId: "a",
    geometry: { x: 10, y: 10, w: 480, h: 360 },
    z: 1,
    winState: "normal",
    view: defaultPlotView(),
    bg: "theme",
    linkGroup: null,
    pinned: false,
    ...over,
  });

  it("round-trips librarySelection, workbookLastChild, and expandedWorkbookIds", () => {
    const datasets = [{ ...makeDataset("a", "first"), workbookId: "w1" }];
    const workbooks = [{ id: "w1", name: "W" }];
    const loaded = parseWorkspace(
      serializeWorkspace({
        datasets,
        workbooks,
        selectedIds: [],
        librarySelection: { kind: "workbook", id: "w1" },
        workbookLastChild: { w1: "worksheet:a" },
        expandedWorkbookIds: ["w1"],
      }),
    );
    expect(loaded.librarySelection).toEqual({ kind: "workbook", id: "w1" });
    expect(loaded.workbookLastChild).toEqual({ w1: "worksheet:a" });
    expect(loaded.expandedWorkbookIds).toEqual(["w1"]);
  });

  it("defaults all three to null/{}/[] for a pre-E2 doc (back-compat)", () => {
    const loaded = parseWorkspace(serializeWorkspace({ datasets: [makeDataset("a", "first")] }));
    expect(loaded.librarySelection).toBeNull();
    expect(loaded.workbookLastChild).toEqual({});
    expect(loaded.expandedWorkbookIds).toEqual([]);
  });

  it("drops a librarySelection with an unrecognized kind or a non-string id", () => {
    const datasets = [makeDataset("a", "first")];
    const base = JSON.parse(serializeWorkspace({ datasets, selectedIds: [] })) as Record<string, unknown>;

    const badKind = { ...base, librarySelection: { kind: "notebook", id: "x" } };
    expect(parseWorkspace(JSON.stringify(badKind)).librarySelection).toBeNull();

    // "worksheet" is deliberately NOT a valid librarySelection kind — a
    // worksheet's "current" is `selectedIds`, never this field (store/
    // libraryPanel.ts's header).
    const worksheetKind = { ...base, librarySelection: { kind: "worksheet", id: "a" } };
    expect(parseWorkspace(JSON.stringify(worksheetKind)).librarySelection).toBeNull();

    const badId = { ...base, librarySelection: { kind: "folder", id: 7 } };
    expect(parseWorkspace(JSON.stringify(badId)).librarySelection).toBeNull();

    const notAnObject = { ...base, librarySelection: "folder:f1" };
    expect(parseWorkspace(JSON.stringify(notAnObject)).librarySelection).toBeNull();
  });

  // Post-merge review fix: a well-formed {kind, id} whose id names no LIVE
  // entity of that kind must still degrade to null — otherwise, e.g., the
  // import-target resolver (resolveImportTargetFolderId) would be fed a
  // dead folder id straight out of a restored librarySelection.
  it("drops a librarySelection naming a dangling id for an otherwise-valid kind", () => {
    const datasets = [makeDataset("a", "first")];
    const doc = JSON.parse(
      serializeWorkspace({ datasets, folders: [{ id: "f1", name: "F", parentId: null, order: 0 }], selectedIds: [] }),
    ) as Record<string, unknown>;
    // "f1" is live, but this doc's librarySelection names a folder id that
    // isn't in `folders` at all.
    doc.librarySelection = { kind: "folder", id: "ghost-folder" };
    expect(parseWorkspace(JSON.stringify(doc)).librarySelection).toBeNull();

    // A real folder id in a DIFFERENT doc (no folders at all) also degrades.
    const noFolders = JSON.parse(serializeWorkspace({ datasets, selectedIds: [] })) as Record<string, unknown>;
    noFolders.librarySelection = { kind: "folder", id: "f1" };
    expect(parseWorkspace(JSON.stringify(noFolders)).librarySelection).toBeNull();

    // Every other kind gets the same per-kind aliveness check.
    const workbookGhost = JSON.parse(serializeWorkspace({ datasets, selectedIds: [] })) as Record<string, unknown>;
    workbookGhost.librarySelection = { kind: "workbook", id: "ghost-wb" };
    expect(parseWorkspace(JSON.stringify(workbookGhost)).librarySelection).toBeNull();

    const reportGhost = JSON.parse(serializeWorkspace({ datasets, selectedIds: [] })) as Record<string, unknown>;
    reportGhost.librarySelection = { kind: "report", id: "ghost-report" };
    expect(parseWorkspace(JSON.stringify(reportGhost)).librarySelection).toBeNull();
  });

  it("keeps a librarySelection whose id names a LIVE entity of the matching kind", () => {
    const datasets = [{ ...makeDataset("a", "first"), workbookId: "w1" }];
    const workbooks = [{ id: "w1", name: "W" }];
    const folders = [{ id: "f1", name: "F", parentId: null, order: 0 }];
    const loaded = parseWorkspace(
      serializeWorkspace({
        datasets,
        workbooks,
        folders,
        selectedIds: [],
        librarySelection: { kind: "workbook", id: "w1" },
      }),
    );
    expect(loaded.librarySelection).toEqual({ kind: "workbook", id: "w1" });
  });

  it("drops workbookLastChild entries for dead workbooks, and non-string values for live ones", () => {
    const datasets = [{ ...makeDataset("a", "first"), workbookId: "w1" }];
    const workbooks = [{ id: "w1", name: "W" }];
    const doc = JSON.parse(
      serializeWorkspace({ datasets, workbooks, selectedIds: [] }),
    ) as Record<string, unknown>;
    doc.workbookLastChild = { w1: "worksheet:a", ghost: "worksheet:gone", stray: 42 };
    const loaded = parseWorkspace(JSON.stringify(doc));
    expect(loaded.workbookLastChild).toEqual({ w1: "worksheet:a" });
  });

  it("filters expandedWorkbookIds to workbooks that survived load", () => {
    const datasets = [{ ...makeDataset("a", "first"), workbookId: "w1" }];
    const workbooks = [{ id: "w1", name: "W" }];
    const doc = JSON.parse(
      serializeWorkspace({ datasets, workbooks, selectedIds: [] }),
    ) as Record<string, unknown>;
    doc.expandedWorkbookIds = ["w1", "ghost", 7];
    const loaded = parseWorkspace(JSON.stringify(doc));
    expect(loaded.expandedWorkbookIds).toEqual(["w1"]);
  });

  it("L0.25: a non-empty restored selectedIds forces librarySelection to null", () => {
    const datasets = [makeDataset("a", "first"), makeDataset("b", "second")];
    const folders = [{ id: "f1", name: "F", parentId: null, order: 0 }];
    const loaded = parseWorkspace(
      serializeWorkspace({
        datasets,
        folders,
        selectedIds: ["a"],
        librarySelection: { kind: "folder", id: "f1" },
      }),
    );
    expect(loaded.selectedIds).toEqual(["a"]);
    expect(loaded.librarySelection).toBeNull();

    // The same doc with an empty selectedIds keeps the folder selection.
    const kept = parseWorkspace(
      serializeWorkspace({
        datasets,
        folders,
        selectedIds: [],
        librarySelection: { kind: "folder", id: "f1" },
      }),
    );
    expect(kept.librarySelection).toEqual({ kind: "folder", id: "f1" });
  });

  it("clamps an oversized restored plot-window position within the passed viewport, leaving sane coords untouched", () => {
    const datasets = [makeDataset("a", "first")];
    const viewport = { width: 1024, height: 768 };
    const plotWindows = [
      winFor({ id: "w1", geometry: { x: 99999, y: 99999, w: 480, h: 360 } }),
      winFor({ id: "w2", geometry: { x: 10, y: 10, w: 480, h: 360 } }),
    ];
    const loaded = parseWorkspace(
      serializeWorkspace({ datasets, plotWindows, focusedWindowId: "w2" }),
      viewport,
    );
    const oversized = loaded.plotWindows.find((w) => w.id === "w1")!;
    const sane = loaded.plotWindows.find((w) => w.id === "w2")!;
    // At least a 40px grabbable margin stays reachable inside the viewport.
    expect(oversized.geometry.x).toBe(viewport.width - 40);
    expect(oversized.geometry.y).toBe(viewport.height - 40);
    expect(sane.geometry.x).toBe(10);
    expect(sane.geometry.y).toBe(10);
  });

  // Post-merge review fix: a maximized window's stored geometry IS the
  // "restore to normal" target restoreWindow/toggleMaximizeWindow apply
  // verbatim on un-maximize (store/windows.ts) — leaving it unclamped just
  // recreates the unreachable-window bug one click later. Clamp it exactly
  // like every other winState.
  it("clamps a MAXIMIZED window's stored (restore-to-normal) position too", () => {
    const datasets = [makeDataset("a", "first")];
    const viewport = { width: 1024, height: 768 };
    const plotWindows = [
      winFor({ id: "w1", winState: "maximized", geometry: { x: 3000, y: 3000, w: 480, h: 360 } }),
    ];
    const loaded = parseWorkspace(
      serializeWorkspace({ datasets, plotWindows, focusedWindowId: "w1" }),
      viewport,
    );
    expect(loaded.plotWindows[0].geometry.x).toBe(viewport.width - 40);
    expect(loaded.plotWindows[0].geometry.y).toBe(viewport.height - 40);
  });

  it("round-trips a lazy dataset's `pending` field intact (the autosave path — workspace.ts's legitimate pending carrier)", () => {
    const d = {
      ...makeDataset("a", "lazy"),
      pending: { kind: "upload" as const, token: "tok-1", bookId: "book-1", rows: 10, cols: 2 },
    };
    const loaded = parseWorkspace(serializeWorkspace({ datasets: [d] }));
    expect(loaded.datasets[0].pending).toEqual(d.pending);
  });
});

describe("workspace plot recipe persistence, project scope (P1.3 wave 2, Lane C)", () => {
  function recipeDataset(): Dataset {
    return {
      id: "a",
      name: "xrd-scan.xy",
      data: {
        time: [0, 1, 2],
        values: [[10, 100, 1], [20, 200, 2], [30, 300, 3]],
        labels: ["2theta", "Intensity", "Ierr"],
        units: ["deg", "cps", "cps"],
        metadata: { technique: "xrd.powder" },
      },
    };
  }

  function recipe(id: string, name: string): PlotRecipe {
    return captureRecipe(
      recipeDataset(),
      { ...defaultPlotView(), xKey: 0, yKeys: [1], errKeys: { 1: 2 } },
      null,
      { id, name, appVersion: "0", now: () => "2026-08-22T00:00:00.000Z" },
    );
  }

  it("round-trips a well-formed recipe list unchanged", () => {
    const datasets = [makeDataset("a", "first")];
    const recipes = [recipe("r1", "XRD standard"), recipe("r2", "XRD zoomed")];
    const loaded = parseWorkspace(serializeWorkspace({ datasets, plotRecipes: recipes }));
    expect(loaded.plotRecipes).toEqual(recipes);
  });

  it("defaults to an empty list for a legacy/absent plotRecipes field (back-compat)", () => {
    const datasets = [makeDataset("a", "first")];
    const loaded = parseWorkspace(serializeWorkspace({ datasets }));
    expect(loaded.plotRecipes).toEqual([]);
  });

  it("drops a malformed entry without throwing or dropping the rest of the doc", () => {
    const datasets = [makeDataset("a", "first")];
    const doc = JSON.parse(
      serializeWorkspace({ datasets, plotRecipes: [recipe("r1", "XRD standard")] }),
    ) as Record<string, unknown>;
    doc.plotRecipes = [
      (doc.plotRecipes as unknown[])[0],
      { id: "bad" }, // missing name/technique/signature/mapping/visual
    ];
    const loaded = parseWorkspace(JSON.stringify(doc));
    expect(loaded.plotRecipes).toHaveLength(1);
    expect(loaded.plotRecipes[0].id).toBe("r1");
  });

  it("never throws on a hand-edited non-array plotRecipes", () => {
    const doc = JSON.parse(
      serializeWorkspace({ datasets: [makeDataset("a", "first")] }),
    ) as Record<string, unknown>;
    doc.plotRecipes = "not an array";
    expect(parseWorkspace(JSON.stringify(doc)).plotRecipes).toEqual([]);
  });
});

// Group O-2: the level order rides along in `data`, so a .dwk round-trip
// preserves it with no schema-version change — and `parseWorkspace`'s
// sanitizer is what keeps a hand-edited file from reintroducing junk. Mirrors
// the P1.4 `cat_levels` gate above, for the same reason and with the same
// well-formed / corrupted pair.
describe("workspace level order (Group O-2)", () => {
  it("round-trips a well-formed level_order unchanged", () => {
    const ds = makeDataset("a", "categorical");
    ds.data = {
      ...ds.data,
      values: [[10, 0], [20, 1], [30, 0]],
      cat_levels: { 1: ["NbAu-1", "NbAu-2"] },
      level_order: { 1: [1, 0] },
    };
    const [restored] = parse(ser([ds]));
    expect(restored.data.level_order).toEqual({ 1: [1, 0] });
    // The CODES in the rows are untouched — the whole point of ordering by
    // display rather than by renumbering.
    expect(restored.data.values).toEqual([[10, 0], [20, 1], [30, 0]]);
  });

  it("a dataset with no level_order round-trips with the key simply absent", () => {
    const ds = makeDataset("a", "plain");
    const [restored] = parse(ser([ds]));
    expect(restored.data.level_order).toBeUndefined();
  });

  it("repairs a hand-edited level_order instead of loading junk into the store", () => {
    const ds = makeDataset("a", "categorical");
    ds.data = { ...ds.data, cat_levels: { 1: ["NbAu-1", "NbAu-2"] } };
    const doc = JSON.parse(ser([ds]));
    doc.datasets[0].data.level_order = { 1: [1, "x", null, 0], 2: "nope" };
    const [restored] = parse(JSON.stringify(doc));
    expect(restored.data.level_order).toEqual({ 1: [1, 0] });
  });

  it("a renamed level round-trips with its codes and order untouched (P2.6 level rename)", () => {
    const ds = makeDataset("a", "categorical");
    ds.data = {
      ...ds.data,
      values: [[10, 0], [20, 1], [30, 0]],
      cat_levels: { 1: ["NbAu-1", "NbAu-2"] },
      level_order: { 1: [1, 0] },
    };
    const r = renameLevelIn(ds.data, undefined, 1, 0, "NbAu-A");
    if (!r.ok) throw new Error(r.reason);
    const [restored] = parse(ser([{ ...ds, data: r.data }]));
    expect(restored.data.cat_levels).toEqual({ 1: ["NbAu-A", "NbAu-2"] });
    expect(restored.data.level_order).toEqual({ 1: [1, 0] });
    expect(restored.data.values).toEqual([[10, 0], [20, 1], [30, 0]]);
  });
});

describe("workspace durable peak table (PRIMARY_SOFTWARE_AUDIT_PLAN P2.1)", () => {
  const table = (): PeakTable =>
    peakTableFromFit(
      {
        peaks: [
          { center: 30.1, fwhm: 0.2, height: 100, bg: 5, eta: null, area: 21, status: "fitted(global)", model: "Gaussian" },
          { center: 43.2, fwhm: 0.25, height: 80, bg: 5, eta: null, area: 19, status: "fitted(global)", model: "Gaussian" },
        ],
        bgCoeffs: [5, 0],
        R2: 0.99,
        rmse: 0.5,
        nPeaks: 2,
        model: "Gaussian",
      },
      {
        datasetId: "a",
        datasetName: "film.xrdml",
        method: "simultaneous",
        bgDegree: 1,
        linkMode: "None",
        constrain: false,
        wavelengthA: 1.5406,
        now: new Date("2026-09-14T12:00:00.000Z"),
      },
    );

  it("survives save -> reopen with identity, model, uncertainty slots and provenance intact", () => {
    const ds = makeDataset("a", "film");
    ds.peakTable = table();
    const [restored] = parse(ser([ds]));
    expect(restored.peakTable).toEqual(ds.peakTable);
    expect(restored.peakTable?.peaks[0].id).toBe(ds.peakTable.peaks[0].id);
    expect(restored.peakTable?.peaks[0].centerErr).toBeNull();
    expect(restored.peakTable?.provenance.wavelengthA).toBe(1.5406);
    expect(restored.peakTable?.provenance.fittedAt).toBe("2026-09-14T12:00:00.000Z");
  });

  it("keeps the user's exclusions across the round trip", () => {
    const ds = makeDataset("a", "film");
    const t = table();
    ds.peakTable = withPeakExcluded(t, t.peaks[1].id, true);
    const [restored] = parse(ser([ds]));
    expect(restored.peakTable?.peaks.map((p) => p.excluded)).toEqual([false, true]);
  });

  it("is additive-optional: a pre-P2.1 doc (no field) loads with no table and no warning", () => {
    const doc = JSON.parse(ser([makeDataset("a", "film")]));
    expect(doc.datasets[0].peakTable).toBeUndefined(); // absent, not written as null
    const loaded = parseWorkspace(JSON.stringify(doc));
    expect(loaded.datasets[0].peakTable).toBeUndefined();
    expect(loaded.migrationWarnings).toEqual([]);
  });

  it("degrades a hand-edited/corrupt record to no table instead of throwing", () => {
    const ds = makeDataset("a", "film");
    ds.peakTable = table();
    const doc = JSON.parse(ser([ds]));
    doc.datasets[0].peakTable.provenance = { datasetId: "" };
    const loaded = parseWorkspace(JSON.stringify(doc));
    expect(loaded.datasets[0].peakTable).toBeUndefined();
  });

  it("routes the saved table through serializePeakTable's defensive copy", () => {
    // Was "does not alias the live record into the saved doc" — VACUOUS, and
    // the review round proved it: `serializeWorkspace` returns a JSON STRING,
    // so `JSON.parse` of it can never alias anything, and replacing
    // `serializePeakTable` with `(t) => t` left the old assertion green. The
    // copy is what has to hold, so assert it on the helper the writer calls.
    const t = table();
    const copy = serializePeakTable(t);
    expect(copy).toEqual(t);
    expect(copy).not.toBe(t);
    expect(copy.peaks[0]).not.toBe(t.peaks[0]);
    expect(copy.provenance.bgCoeffs).not.toBe(t.provenance.bgCoeffs);
    copy.peaks[0].center = 999;
    copy.provenance.bgCoeffs.push(99);
    expect(t.peaks[0].center).toBe(30.1);
    expect(t.provenance.bgCoeffs).toEqual([5, 0]);
  });

  it("a table whose fingerprint no longer matches still round-trips verbatim", () => {
    // The `.dwk` layer stores; the READERS decide (lib/peakTable.ts's
    // INVALIDATION header). Saving must never quietly drop a stale table, or
    // reopening would lose the record the user can still see and re-fit.
    const ds = makeDataset("a", "film");
    ds.peakTable = { ...table(), provenance: { ...table().provenance, fingerprint: "fp-stale" } };
    const [restored] = parse(ser([ds]));
    expect(restored.peakTable?.provenance.fingerprint).toBe("fp-stale");
  });
});
