// The save/reopen inventory: one fixture holding every kind of thing a user can
// create, built with the store's own actions where there is one, saved through
// the real Save path (`prepareWorkspaceState` + `serializeWorkspace`), reopened
// into a reset store (`parseWorkspace` + `loadWorkspace`), and compared object
// by object. Add a row here when a new kind of saved work appears.
import { beforeAll, describe, expect, it, vi } from "vitest";

import { mergeWorkspace } from "../lib/workspaceMerge";
import { createFigureDocument } from "../lib/figureDocument";
import { captureRecipe } from "../lib/plotRecipe";
import { defaultPlotView } from "../lib/plotview";
import { sanitizeTechniqueViewMemory } from "../lib/techniqueViewMemorySanitize";
import { sanitizePageDocument } from "../lib/pageDocument";
import { sanitizeSampleProfile } from "../lib/sampleGeometry";
import { DEFAULT_TERNARY_FIELD } from "../lib/ternaryProject";
import type { OriginFigureEntry } from "../lib/originFigures";
import type { Dataset } from "../lib/types";
import { parseWorkspace, serializeWorkspace, type LoadedWorkspace } from "../lib/workspace";
import { prepareWorkspaceState } from "./workspacePrepare";
import { useApp, type AppState } from "./useApp";

const app = () => useApp.getState();

const data = (): Dataset["data"] => ({
  time: [0, 1, 2, 3],
  values: [
    [1, 10, 0.1, 0],
    [2, 20, 0.2, 1],
    [3, NaN, -0, 0],
    [4, Infinity, -Infinity, 1],
  ],
  labels: ["M", "Err", "T", "phase"],
  units: ["emu", "emu", "K", ""],
  metadata: {
    text_columns: { note: ["a", 'quo"te', "sl/ash\\", "\u{1F9EA}"] },
    x_column_name: "H",
    x_column_unit: "Oe",
    big: 2 ** 60,
  },
});

const mk = (id: string, name: string): Dataset => ({ id, name, data: data() });

/** Every saved part of the store, by the name a user would give it. */
const ITEMS: Record<string, (s: AppState) => unknown> = {
  "worksheet cells (incl. NaN/Inf/-0)": (s) => s.datasets.map((d) => d.data),
  "raw data + corrections": (s) => s.datasets.map((d) => [d.raw, d.corrections, d.bgRef]),
  "worksheet names": (s) => s.datasets.map((d) => d.name),
  "notes, tags, colours": (s) => s.datasets.map((d) => [d.notes, d.tags, d.rowStyle]),
  "formula columns": (s) => s.datasets.map((d) => [d.formulas, d.colFormulas]),
  "error bindings": (s) => s.datasets.map((d) => d.errorRoles),
  "column roles, types, designations": (s) => s.datasets.map((d) => [d.channelRoles, d.channelTypes, d.columnDesignations]),
  "column props (comment, format)": (s) => s.datasets.map((d) => d.columnProps),
  "worksheet view (hidden, frozen, label rows, rules, protection)": (s) =>
    s.datasets.map((d) => [d.hiddenCols, d.frozenCols, d.frozenRows, d.labelRows, d.cellRules, d.protectedSheet]),
  "row exclusions and filters": (s) => s.datasets.map((d) => [d.excludedRows, d.filter, d.filterHide]),
  "fit spec (holds, bounds)": (s) => s.datasets.map((d) => d.fitSpec),
  "peak table and reflectivity fits": (s) => s.datasets.map((d) => [d.peakTable, d.reflFits]),
  "linked source files": (s) => s.datasets.map((d) => [d.source, d.versionOf, d.importedAt]),
  "analysis recipes and derived sheets": (s) => s.datasets.map((d) => [d.analysisRecipe, d.derivedFrom, d.linkedCurves]),
  "folders": (s) => [s.folders, s.datasets.map((d) => [d.folderId, d.order]), s.expandedFolders],
  workbooks: (s) => [s.workbooks, s.datasets.map((d) => d.workbookId), s.expandedWorkbookIds, s.workbookLastChild],
  selection: (s) => [s.activeId, s.selectedIds, s.librarySelection],
  "smart folders": (s) => s.smartFolders,
  collections: (s) => s.collections,
  reports: (s) => s.reports,
  "analysis results": (s) => s.analysisResults.map(({ sourceFingerprint: _, ...r }) => r), // stamped at save
  "pipeline and recalc mode": (s) => [s.macroSteps.map((m) => ({ ...m, id: "" })), s.recalcMode], // ids are reminted on load
  "figure documents": (s) => s.figureDocs,
  "editable figures": (s) => s.editableFigures,
  "figure pages": (s) => s.pages,
  "origin figures and fidelity": (s) => [s.originFigures, s.originFidelity],
  "saved plot specs": (s) => s.savedPlotSpecs,
  "quick plot templates": (s) => s.quickPlotTemplates,
  "plot recipes": (s) => s.plotRecipes,
  "saved ROIs": (s) => s.savedRois,
  "map views (limits, slices, annotations)": (s) => s.mapViews,
  "ternary settings": (s) => s.ternaryFigures,
  "named ranges": (s) => s.namedRanges,
  "sample profiles": (s) => s.savedSampleProfiles,
  "recode mappings": (s) => s.savedRecodeMappings,
  "project notes, comment, results log": (s) => [s.projectNotes, s.projectComment, s.resultsLog],
  "details columns": (s) => s.visibleDetailsColumns,
  "tool window layout": (s) => s.toolWindowLayout,
  "technique view memory": (s) => s.techniqueViewMemory,
  "plot windows (geometry, title, kind, bg, pin)": (s) =>
    s.windowsForSave().map((w) => ({ ...w, view: undefined, document: undefined })),
  "focused plot view (every style option)": (s) => {
    const w = s.windowsForSave().find((x) => x.id === s.focusedWindowId);
    return w?.view;
  },
  "plot window documents": (s) => s.windowsForSave().map((w) => (w.kind === "plot" ? w.document : undefined)),
};

function author(): void {
  app().addDataset(mk("d1", 'sample "A" / \u{1F9EA}'));
  app().addDataset(mk("d2", "x".repeat(600)));
  app().addDataset({ id: "d3", name: "empty", data: { time: [], values: [], labels: [], units: [], metadata: {} } });
  const folder = app().createFolder(null, 'f "1"/x');
  const sub = app().createFolder(folder, "sub");
  app().moveDatasetToFolder("d2", sub);
  app().toggleFolderExpanded(folder);
  useApp.setState((s) => ({
    workbooks: [{ id: "wb1", name: "book \u{1F9EA}", folderId: folder, order: 0 }],
    expandedWorkbookIds: ["wb1"],
    workbookLastChild: { wb1: "d1" },
    datasets: s.datasets.map((d) => ({ ...d, workbookId: "wb1" })),
  }));
  app().setDatasetNotes("d1", "cooled in 1 T");
  app().addDatasetTag("d1", "bulk");
  app().addFormula("d1", "Mx2", "M*2");
  app().setErrorRoles("d1", [{ channel: 1, target: 0, axis: "y", side: "both" }]);
  app().setRowsExcluded("d1", [2]);
  app().setDatasetFilter("d1", [{ col: 0, kind: "range", min: 1, max: 3 }]);
  app().setChannelType("d1", 3, "nominal");
  useApp.setState((s) => ({
    datasets: s.datasets.map((d) =>
      d.id !== "d1"
        ? d
        : {
            ...d,
            raw: data(),
            corrections: { x_offset: 1, y_offset: 0.5 } as never,
            bgRef: { datasetId: "d2", interp: "linear" },
            channelRoles: { 2: "label" as const },
            columnDesignations: { 1: "Y-error" as never },
            columnProps: { [-1]: { comment: "field" }, 0: { comment: "moment", format: { kind: "sci", digits: 3 } } } as never,
            hiddenCols: [2],
            frozenCols: 1,
            frozenRows: 2,
            labelRows: ["units", "comments"] as never,
            protectedSheet: true,
            rowStyle: { color: ["#ff0000", "s2", "", ""] },
            fitSpec: {
              model: "gauss",
              xKey: null,
              yKey: 0,
              params: [1, 2, 3],
              exitFlag: 1,
              fixed: [true, false, false],
              lower: [null, 0, 0],
              upper: [null, 9, 9],
              constraints: ["p3=p2*2"],
            } as never,
            reflFits: [{ id: "rf1", at: "2026-01-01" }],
            source: { path: "/data/m.dat", kind: "path" as const, checksum: "abc", mtime: 5, size: 10 },
            importedAt: "2026-01-01T00:00:00.000Z",
            versionOf: "d2",
            colFormulas: { 2: { expr: "col(1)*2", mode: "never" as const } },
            cellRules: { 0: [{ kind: "value", op: "nan", tone: "ok" }] } as never,
            derivedFrom: { datasetId: "d2", pipeline: "smooth" },
          },
    ),
  }));
  app().addSmartFolder("hot", "tag:bulk");
  app().saveAsPlotSpec("spec", { version: 1, zones: { x: null, y: [{ datasetId: "d1", channel: 0 }], group: null, facet: null, yErr: [], xErr: null }, mark: "line" } as never);
  app().saveQuickPlotTemplate("d1", { xKey: null, yKeys: [0], errorBindings: [], ignoredKeys: [] }, "line" as never, "tpl", { kind: "schema" });
  app().setPlotRecipes([captureRecipe(app().datasets[0], defaultPlotView(), null, { id: "rc1", name: "recipe", appVersion: "0" })]);
  useApp.setState({
    analysisResults: [
      {
        version: 1,
        id: "ar1",
        name: "Stats",
        producer: { id: "descriptive", label: "Stats", version: 1 },
        sources: [{ datasetId: "d1", role: "input" }],
        outputs: [{ datasetId: "d1", role: "linked-worksheet" }],
        scalarValues: { mean: 2.5 },
        parameters: { alpha: 0.05 },
        warnings: [],
        createdAt: "2026-01-01T00:00:00.000Z",
        notes: "n",
      } as never,
    ],
    figureDocs: [
      { id: "fd1", name: "doc", datasetId: "d1", live: true, config: { style: "aps", fmt: "pdf", title: "t", xScale: "linear", yScale: "log" } as never },
    ],
    techniqueViewMemory: sanitizeTechniqueViewMemory({ "xrd.powder": { ...defaultPlotView(), yKeys: [0] } }),
  });
  app().addCollection("bulk ones", "bulk");
  app().addReport("Fit report", { title: "R", sections: [] }, "d1");
  app().addRefLine("x", 1.5);
  app().setPlotTitle("T \u{1F9EA}");
  app().setXAxisLabel("H");
  app().setYAxisLabel("M");
  app().setXKey(null);
  app().setYKeys([0, 2]);
  app().setY2Keys([2]);
  app().setY2AxisLabel("temp");
  app().setY2Lim([0, 1]);
  app().setXLim([0, 3]);
  app().setYLim([null, 9]);
  app().setSeriesStyle(0, { color: "#123456", width: 3 });
  app().setSeriesLabel(0, "moment");
  app().setLegendXY([0.2, 0.3]);
  app().addAnnotation(1, 2, "note");
  app().addRegionShade({ x1: 0, y1: 0, x2: 1, y2: 1, fill: "#00ff00" });
  app().addShape({ kind: "line", x1: 0, y1: 0, x2: 1, y2: 1 } as never);
  app().setXFmt({ mode: "sci", digits: 2, breaks: [[1, 2]] });
  app().setWaterfall(0.2);
  app().setAxisLabelOffset("x", [3, 4]);
  app().setAxisLabelStyle("y", { bold: true });
  app().setShowGrid(false);
  app().saveRoi("roi"); // no live ROI yet -> null is fine
  useApp.setState({
    savedRois: [{ id: "roi1", name: "r", kind: "rect", rect: { space: "map", axes: ["H", "T"], x0: 0, x1: 1, y0: 0, y1: 1 } } as never],
  });
  app().setMapColorLimits("d1", [0, 5]);
  app().setMapColormap("d1", "magma");
  app().setMapLogZ("d1", true);
  app().addMapSlice("d1", { kind: "h", a: { x: 0, y: 1 }, width: 0.1, space: "angular" });
  app().saveTernaryFigure("d1", { picks: { a: 0, b: 1, c: 2, colorBy: null }, field: { ...DEFAULT_TERNARY_FIELD, kind: "contour" } });
  useApp.setState({ savedRecodeMappings: [{ id: "rm", name: "m", mapping: { groups: [{ newLabel: "x", from: ["a"] }] }, sourceLevels: ["a", "b"], createdAt: "2026-01-01T00:00:00.000Z" }] });
  app().setSavedSampleProfiles(() => [{ id: "sp", name: "s", savedAt: "2026-01-01T00:00:00.000Z", profile: sanitizeSampleProfile({ version: 1 })! }], "p");
  app().insertStep({ id: "s1", kind: "ui", label: "grid", code: "qz.setShowGrid(true)", enabled: true, params: {} } as never);
  app().setRecalcMode("manual");
  app().toggleVisibleDetailsColumn("notes" as never);
  app().setToolWindowLayout("curvefit", { x: 10, y: 20, width: 300, height: 200, collapsed: true });
  const fig = createFigureDocument({ id: "fig1", name: "Fig 1", datasetId: "d1", view: app().windowsForSave()[0].view });
  useApp.setState({
    editableFigures: [fig],
    projectNotes: [{ id: "n1", name: "log", text: "did things", created: 1, updated: 2 } as never],
    projectComment: "c",
    resultsLog: [{ id: "l1", at: 5, what: "fit", data: "d", summary: "a=1" }],
    namedRanges: [{ id: "nr1:a", name: "r1", scope: { kind: "sheet", datasetId: "d1" }, target: { datasetId: "d1", cols: [0], rows: { from: 1, to: 2 } } }],
    originFigures: [
      { id: "of1", stem: "s", figure: { name: "Graph1", curves: [] } as never, datasetId: "d1", siblingIds: ["d1"] } as OriginFigureEntry,
    ],
  });
  useApp.setState({
    pages: [
      sanitizePageDocument({
        schema: "quantized.page",
        version: 2,
        id: "pg1",
        name: "Page 1",
        rows: 1,
        cols: 2,
        panels: [{ figureId: "fig1", label: "x", title: "t" }, { figureId: null, label: null, title: null }],
        output: { format: "svg", dpi: 600 },
        layout: {},
      })!,
    ],
  });
  app().createWindow("d2", undefined, 'win "2"');
  app().createDocumentWindow("worksheet", "d1");
  app().createDocumentWindow("map", "d1");
  app().createSnapshotWindow({
    payload: { data: [[0, 1], [1, NaN]], series: [{ label: "M", unit: "" }], xLabel: "H", xUnit: "Oe" } as never,
    styleList: null,
    labelList: null,
    errorBars: [],
    plotted: [0],
    colorByColumns: [],
    hidden: null,
  });
  app().createPanelWindow(["d1", "d2"], "grid");
}

const viewport = { width: 5000, height: 5000 };
let before: Record<string, unknown> = {};
let after: Record<string, unknown> = {};
let appended: LoadedWorkspace;
let saved = "";

const snapshot = (s: AppState): Record<string, unknown> =>
  Object.fromEntries(Object.entries(ITEMS).map(([k, read]) => [k, structuredClone(read(s))]));

async function save(): Promise<string> {
  const state = await prepareWorkspaceState(app);
  if (!state) throw new Error("nothing to save");
  return serializeWorkspace(state);
}

beforeAll(async () => {
  const initial = useApp.getState();
  author();
  const state = await prepareWorkspaceState(app);
  saved = serializeWorkspace(state!);
  before = { ...snapshot(app()), "technique view memory": structuredClone(state!.techniqueViewMemory) };
  useApp.setState(initial, true);
  appended = parseWorkspace(saved, viewport);
  app().loadWorkspace(parseWorkspace(saved, viewport));
  await vi.waitFor(() => expect(app().datasets.length).toBe(3));
  after = snapshot(app());
});

const empty = (v: unknown): boolean =>
  v === undefined || v === null || v === "" ||
  (Array.isArray(v) ? v.every(empty) : typeof v === "object" && Object.values(v as object).every(empty));

describe("save, reopen in a fresh store", () => {
  it("has something to lose under every item", () => {
    expect(Object.keys(ITEMS).filter((k) => empty(before[k]))).toEqual([]);
  });

  it.each(Object.keys(ITEMS))("keeps %s", (key) => {
    expect(after[key]).toEqual(before[key]);
  });

  it("writes the same document again", async () => {
    const strip = (t: string) => {
      const d = JSON.parse(t) as { pipeline: { id: string }[] };
      return { ...d, savedAt: "", pipeline: d.pipeline.map((p) => ({ ...p, id: "" })) };
    };
    expect(strip(await save())).toEqual(strip(saved));
  });
});

describe("Append project", () => {
  it("keeps every per-worksheet field", () => {
    let n = 0;
    const out = mergeWorkspace([], appended, () => `n${n++}`, new Set(), () => `w${n++}`);
    const strip = (d: Dataset) => ({ ...d, folderId: undefined, workbookId: undefined });
    expect(out.datasets.map(strip)).toEqual(appended.datasets.map(strip));
  });
});
