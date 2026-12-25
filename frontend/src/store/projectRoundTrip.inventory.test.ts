// The save/reopen inventory: one fixture holding every kind of thing a user can
// create, built with the store's own actions where there is one, saved through
// the real Save path (`prepareWorkspaceState` + `serializeWorkspace`), reopened
// into a reset store (`parseWorkspace` + `loadWorkspace`), and compared object
// by object; then the same through Pack Project, the crash-recovery autosave and
// the copy a closing page leaves. A new store field, `.dwk` key or worksheet field
// FAILS "nothing is forgotten" below until it has a row here, or a reason in
// SESSION / DATASET_NOT_COMPARED / DOC_NOT_AUTHORED.
import { beforeAll, describe, expect, it, vi } from "vitest";

import { mergeWorkspace } from "../lib/workspaceMerge";
import { createFigureDocument } from "../lib/figureDocument";
import { captureRecipe } from "../lib/plotRecipe";
import { defaultPlotView } from "../lib/plotview";
import { sanitizeTechniqueViewMemory } from "../lib/techniqueViewMemorySanitize";
import { sanitizePageDocument } from "../lib/pageDocument";
import { sanitizeSampleProfile } from "../lib/sampleGeometry";
import { loadAutosaveGeneration, resetAutosaveStashState, saveAutosave, setAutosaveBackend, stashAutosave } from "../lib/autosave";
import { memoryBackend } from "../lib/autosaveBackend";
import { createPageDocument } from "../lib/pageDocumentActions";
import { DATASET, V034_TOP_KEYS, WORKSPACE_TOP } from "../lib/workspaceForwardCompat";
import { flushLinkedCurves, watchLinkedCurves } from "./linkedCurvesSync";
import { serializeCurrentWorkspaceForPack } from "./packProjectContent";
import { sanitizePeakTable } from "../lib/peakTable";
import { sanitizeCorrectionRecipe } from "../lib/signalRecipe";
import { DEFAULT_TERNARY_FIELD } from "../lib/ternaryProject";
import type { OriginFigureEntry } from "../lib/originFigures";
import type { Dataset } from "../lib/types";
import { saveTemplate } from "../lib/template";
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
  "unresolved bundle source links": (s) => s.datasets.map((d) => d.heldSource),
  "formula errors and legacy group": (s) => s.datasets.map((d) => [d.formulaErrors, d.group]),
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
  "window layout (docks, tabs, open tools, pins)": (s) => s.windowLayout,
  "open Figure Page session": (s) => s.pageSession && { draft: s.pageSession.draft, slots: s.pageSession.slots },
  "unreadable fit models carried along": (s) => s.fitModelCarry,
  "technique view memory": (s) => s.techniqueViewMemory,
  "focused window": (s) => s.focusedWindowId,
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
  // A live linked graph: the app builds its columns from the source, and rebuilds them after an open.
  app().addDataset({ ...mk("d4", "graph of d1"), linkedCurves: [{ datasetId: "d1", xKey: null, yKey: 0, label: "M of d1" }] });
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
      { id: "of1", stem: "s", figure: { name: "Graph1", curves: [], annotations: [] } as never, datasetId: "d1", siblingIds: ["d1"] } as OriginFigureEntry,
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
  useApp.setState((s) => ({
    datasets: s.datasets.map((d) =>
      d.id !== "d2" ? d : {
        ...d,
        heldSource: { kind: "bundle" as const, path: "sources/x.dat", checksum: "sha256:ab" },
        formulaErrors: { 0: "bad column" } as never,
        filter: [{ col: 0, kind: "range" as const, min: 0, max: 2 }],
        filterHide: true,
        derivedFrom: { datasetId: "d1", pipeline: "smooth" },
        analysisRecipe: sanitizeCorrectionRecipe({
          kind: "signal-correction", version: 1, operation: "Smooth", channels: [{ index: 0, label: "M", unit: "emu" }], xUnit: "Oe",
          params: { smoothEnabled: true, smoothMethod: "moving", smoothWindow: 5, signalChannels: [0] },
        })!,
        peakTable: sanitizePeakTable({
          version: 1,
          peaks: [{ id: 1, center: 1, height: 2, fwhm: 1, area: 3, bg: 0 }],
          provenance: { datasetId: "d2", datasetName: "x", method: "simultaneous", model: "gaussian", bgDegree: 0, bgCoeffs: [1], fittedAt: "2026-01-01" },
        })!,
        group: "batch 1",
      },
    ),
    fitModelCarry: [{ version: 99, name: "from a newer release" }],
    pageSession: { key: "k", draft: createPageDocument({ id: "pg2", name: "Unsaved page", rows: 1, cols: 1 }), slots: [{ source: null, label: "a", title: "panel" }] } as never,
    layoutMode: "windows",
    selectedIds: ["d1", "d3"], // not what an open falls back to
    originFidelity: [{ id: "of", stem: "s", siblingIds: ["d1"], manifest: { version: 1, container: "opj", status: "exact", graph_records_total: 1, graph_records_actionable: 1, graph_records_filtered: 0, omissions: [], filtered_figures: [] } }],
  }));
  saveTemplate({ version: 1, name: "my template", steps: [], outputs: [] });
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
  layOut();
  watchLinkedCurves();
  flushLinkedCurves();
}

/** Docked plots, two tools sharing a dock as tabs (the second in front), a closed window and a pin. */
function layOut(): void {
  const at = (slot: "right" | "centre" | null, order: number, open = true) => ({ slot, order, share: 0.5, lastSlot: slot, open });
  const plots = app().plotWindows.filter((w) => w.kind === "plot").map((w, i) => [`plot:${w.id}`, at("centre", i)]);
  useApp.setState({
    windowLayout: {
      v: 1,
      placements: { ...Object.fromEntries(plots), data: at("right", 2, false), "tool:curvefit": at("right", 0), "tool:peaks": at("right", 1) },
      z: [], edges: { left: 0, right: 320, bottom: 0 }, centre: "grid", data: { pinned: "d1", follow: "library" },
      pins: { "tool:peaks": "d2" }, tabs: { right: "tool:peaks" },
    } as never,
  });
}

const viewport = { width: 5000, height: 5000 };
let before: Record<string, unknown> = {};
let initialState: AppState;
let authored: AppState;
let appended: LoadedWorkspace;
let saved = "";

const snapshot = (s: AppState): Record<string, unknown> =>
  Object.fromEntries(Object.entries(ITEMS).map(([k, read]) => [k, structuredClone(read(s))]));

async function save(): Promise<string> {
  const state = await prepareWorkspaceState(app);
  if (!state) throw new Error("nothing to save");
  return serializeWorkspace(state);
}

/** What the autosave hook hands the autosave (useWorkspaceAutosave's `workspaceForSave`). */
const forAutosave = async (): Promise<AppState> => (await prepareWorkspaceState(app))!;

/** Each way out of the store and back: the reopened store's own workspace. */
const ROUTES: Record<string, () => Promise<LoadedWorkspace>> = {
  "save and reopen": async () => parseWorkspace(await save(), viewport),
  "Pack Project": async () => {
    const packed = await serializeCurrentWorkspaceForPack();
    if (!packed.ok) throw new Error(packed.message);
    return parseWorkspace(packed.content, viewport);
  },
  "crash recovery (autosave)": async () => {
    setAutosaveBackend(memoryBackend());
    expect(await saveAutosave(await forAutosave())).toBe(true);
    return (await loadAutosaveGeneration())!.workspace;
  },
  "crash recovery (closing page)": async () => {
    setAutosaveBackend(memoryBackend());
    await loadAutosaveGeneration(); // the codec is in, as after any startup
    expect(stashAutosave(await forAutosave())).toBe(true);
    const back = (await loadAutosaveGeneration())!.workspace;
    localStorage.clear();
    resetAutosaveStashState();
    return back;
  },
};
/** A route that deliberately leaves an item out, and why. */
const LEFT_OUT: Record<string, Record<string, string>> = {
  "Pack Project": { "unresolved bundle source links": "relative to a folder the new bundle is not" },
};

beforeAll(async () => {
  useApp.setState({ layoutMode: "windows" }); // the default for a user; classic mode writes no window layout
  initialState = useApp.getState();
  author();
  authored = useApp.getState();
  const state = await prepareWorkspaceState(app);
  saved = serializeWorkspace(state!);
  before = { ...snapshot(app()), "technique view memory": structuredClone(state!.techniqueViewMemory) };
  appended = parseWorkspace(saved, viewport);
});

const empty = (v: unknown): boolean =>
  v === undefined || v === null || v === "" ||
  (Array.isArray(v) ? v.every(empty) : typeof v === "object" && Object.values(v as object).every(empty));

/** Store fields that are not project content: what is open, hovered or in progress, and per-user preferences. */
const SESSION = new Set<string>(`
  plotCanvasBounds worksheetSelections history future viewHistory viewFuture historySuppressed reductionsOpen
  reductionsMethod reimportAllRows reimportAllBusy reimportAllCommitted regionPicked selectedAnnotationId
  splitDialogTargetId drawShapeKind selectedShapeId recipeSourcesComplete originWorksheetSeed libraryPanelWidth
  revealTarget activeDrag activeDragPress originFidelitySectionExpanded expandedOriginGroupIds graphBuilderOpen
  graphBuilderSeed activePlotSpecId qfitRoi qfitRoiFor qfitModel qfitBusy qfitResult qfitResultModel qfitResultCurve
  qfitError gadgetMode gadgetBusy gadgetError gadgetIntegrateResult gadgetStatsResult gadgetDerivResult derivOverlay
  gadgetFftPreview gadgetCursors gadgetCursorResult gadgetMeasure gadgetCurveB selection trash trashOpen searchOpen
  recent currentProject projectDirty dirtyRevision restoredRevision browserFileName figurePublicationSession
  pendingRecipeApplication quickFigureBuilderDatasetId quickFigureBuilderSeed quickFigureBuilderOverlays pageDocSeed
  mapPaintedLimits rsmPeaks mapRoi mapRuler mapPolygon mapSector roiCutsOpen openNoteIds separatePreview docEpoch
  macroRecording pipelineRunning prefsOpen cmdkOpen curveFitOpen hysteresisOpen peaksOpen reflectivityOpen
  spinAsymmetryOpen reflectivitySeed reflectivityFitRecordId baselineOpen calculatorsOpen magToolsOpen rsmOpen
  digitizerOpen datasetMathOpen reflMapFor datasetMathMode tabulateOpen distributionOpen signalProcessingOpen
  dataFilterOpen statsChooserOpen peakWizardOpen importWizardOpen pipelineOpen figureBuilderOpen figurePageOpen
  statStageSeed waterfallOpen reflViewOpen columnSwitcherOpen shortcutsOpen textFormatHelpOpen peakOverlay
  peakWizardEdit baselineAnchorEdit mapMethod mapRes contourOn contourLevelCount contourScale worksheetId openReportId
  openAnalysisResultId figureDocSeed leftCollapsed rightCollapsed stageTab theme themeMode accent density palette
  autoSeriesStyles reduceMotion wheelZoom defaultTrace defaultLineWidth defaultGrid copyFigureTransparent
  opjWriteMatrices layoutTileBelow antialias sigFigs notation confirmRemove excludedDisplay originBookClickOpens
  defaultPanelFit inspectorPanelWidth plotTool integral fwhmResult status sheetCursor statusDanger statusWarn`.trim().split(/\s+/));
/** Saved, but compared by the row named. */
const BY_ROW: Record<string, string> = {
  fitOverlay: "plot window documents",
  baselineOverlay: "plot window documents",
  plotWindows: "plot windows (through windowsForSave)",
  windowArrangements: "`windowPages`: store/windowPagePersist.test.ts",
  composition: "`windowPages`: store/windowPagePersist.test.ts",
  layoutMode: "a preference; window layout is saved only while it is \"windows\"",
  staleDatasets: "analysis results: stamped at save, rebuilt on open",
  staleFits: "analysis results: stamped at save, rebuilt on open",
};
const DATASET_NOT_COMPARED: Record<string, string> = {
  pending: "a lazy book: every save loads it first",
  installEpoch: "session counter",
  cellFormulaErrors: "derived at recalculation",
  dirtyCells: "derived at recalculation",
};
const DOC_NOT_AUTHORED: Record<string, string> = {
  librarySelection: "excludes a worksheet selection, so it has its own test below",
  windowPages: "needs a decoded Origin page: store/windowPagePersist.test.ts",
};
const VIEW = new Set(Object.keys(defaultPlotView()));

/** The store fields / worksheet fields a reader touches. */
function reads(run: (spy: AppState) => unknown): { store: Set<string>; dataset: Set<string> } {
  const store = new Set<string>();
  const dataset = new Set<string>();
  const spyOn = <T extends object>(o: T, seen: Set<string>): T => new Proxy(o, { get: (x, k, r) => (seen.add(String(k)), Reflect.get(x, k, r)) });
  const ds = authored.datasets.map((d) => spyOn(d, dataset));
  run(new Proxy(authored, { get: (x, k, r) => (store.add(String(k)), k === "datasets" ? ds : Reflect.get(x, k, r)) }));
  return { store, dataset };
}

describe("nothing is forgotten", () => {
  it("every store field has a row, or is listed as session state", () => {
    const rows = new Set(Object.values(ITEMS).flatMap((read) => [...reads(read).store]));
    const fields = Object.entries(initialState).filter(([, v]) => typeof v !== "function").map(([k]) => k);
    expect(fields.filter((k) => !rows.has(k) && !VIEW.has(k) && !SESSION.has(k) && !(k in BY_ROW))).toEqual([]);
    expect([...SESSION].filter((k) => !fields.includes(k) || rows.has(k))).toEqual([]); // no stale entry
  });

  it("every worksheet field has a row", () => {
    const rows = new Set(Object.values(ITEMS).flatMap((read) => [...reads(read).dataset]));
    expect(Object.keys(DATASET).filter((k) => k !== "id" && !rows.has(k) && !(k in DATASET_NOT_COMPARED))).toEqual([]);
    const held = (k: string) => authored.datasets.some((d) => !empty((d as unknown as Record<string, unknown>)[k]));
    expect(Object.keys(DATASET).filter((k) => !held(k) && !(k in DATASET_NOT_COMPARED))).toEqual([]);
  });

  it("the fixture's file holds every key the format has", () => {
    const doc = JSON.parse(saved) as Record<string, unknown>;
    expect([...V034_TOP_KEYS, ...Object.keys(WORKSPACE_TOP)].filter((k) => empty(doc[k]) && !(k in DOC_NOT_AUTHORED))).toEqual([]);
  });
});

describe.each(Object.keys(ROUTES))("%s, in a fresh store", (route) => {
  let after: Record<string, unknown> = {};
  let warned: string[] = [];
  beforeAll(async () => {
    useApp.setState(authored, true);
    const ws = await ROUTES[route]();
    warned = ws.migrationWarnings;
    useApp.setState(initialState, true);
    app().loadWorkspace(ws);
    await vi.waitFor(() => expect(app().datasets.length).toBe(authored.datasets.length));
    watchLinkedCurves(); // the open loads this lazily: run it now, so the comparison is always after the rebuild
    flushLinkedCurves();
    after = snapshot(app());
  });

  it.each(Object.keys(ITEMS))("keeps %s", (key) => {
    if (LEFT_OUT[route]?.[key]) expect(empty(after[key])).toBe(true);
    else expect(after[key]).toEqual(before[key]);
  });

  it("warns about nothing else", () => {
    // The two that are true of this fixture: a fit model only a newer release reads, and an unsaved page brought back.
    expect(warned.filter((w) => !w.includes("from a newer release") && !w.startsWith("restored your unsaved figure page"))).toEqual([]);
  });
});

describe("save, reopen in a fresh store", () => {
  beforeAll(() => {
    useApp.setState(initialState, true);
    app().loadWorkspace(parseWorkspace(saved, viewport));
    watchLinkedCurves();
    flushLinkedCurves();
  });

  it("has something to lose under every item", () => {
    expect(Object.keys(ITEMS).filter((k) => empty(before[k]))).toEqual([]);
  });

  it("writes the same document again", async () => {
    const strip = (t: string) => {
      const d = JSON.parse(t) as { pipeline: { id: string }[] };
      return { ...d, savedAt: "", pipeline: d.pipeline.map((p) => ({ ...p, id: "" })) };
    };
    expect(strip(await save())).toEqual(strip(saved));
  });
});

it("a selected Library row (instead of worksheets) comes back", async () => {
  useApp.setState(authored, true);
  app().setLibrarySelection({ kind: "workbook", id: "wb1" });
  const ws = parseWorkspace(await save(), viewport);
  useApp.setState(initialState, true);
  app().loadWorkspace(ws);
  expect(app().librarySelection).toEqual({ kind: "workbook", id: "wb1" });
});

describe("Append project", () => {
  it("keeps every per-worksheet field", () => {
    let n = 0;
    const out = mergeWorkspace([], appended, () => `n${n++}`, new Set(), () => `w${n++}`);
    const strip = (d: Dataset) => ({ ...d, folderId: undefined, workbookId: undefined, heldSource: undefined }); // relative to the other project's folder
    expect(out.datasets.map(strip)).toEqual(appended.datasets.map(strip));
  });
});
