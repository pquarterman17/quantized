// Save/reopen round-trip completeness (2026-10-01 audit): a user-visible
// setting that silently resets after File ▸ Save workspace + reopen is a
// data-integrity bug. Each case writes a value through the REAL serializer
// (`serializeWorkspace`) and reads it back through the REAL parser
// (`parseWorkspace`), then compares — the only check that catches a field
// the writer emits but the reader never picks up.
import { describe, expect, it } from "vitest";

import { createFigureDocument } from "./figureDocument";
import { mapViewFor } from "./mapView";
import type { FigureDoc } from "./figuredoc";
import { defaultPlotView, type PlotView, type PlotWindow } from "./plotview";
import type { FrozenPlotBundle } from "./plotsnapshot";
import type { Dataset, FitSpec } from "./types";
import { isRange, legendXYOrNull } from "./plotviewDecor";
import { parseWorkspace, serializeWorkspace } from "./workspace";

const VIEWPORT = { width: 5000, height: 5000 };

const ds: Dataset = {
  id: "d1",
  name: "D",
  data: {
    time: [0, 1, 2],
    values: [[1, 2, 3], [4, 5, 6], [7, 8, 9]],
    labels: ["a", "b", "c"],
    units: ["", "", ""],
    metadata: {},
  },
};

const roundTrip = (state: Parameters<typeof serializeWorkspace>[0]) =>
  parseWorkspace(serializeWorkspace(state), VIEWPORT);

/** Every PlotView field set to a NON-default value. */
// (exchangeXY stays false: it is refused beside the polar / stack / inset values set here; see its own tests below.)
function everyFieldChanged(): PlotView {
  return {
    yScale: "log", xScale: "reciprocal", showGrid: false, showLegend: false, legendPos: "sw",
    legendXY: [0.2, 0.3], legendSize: [200, 100], legendFrameXY: [0.1, 0.4], legendStatic: true, legendTitle: "T",
    axisLabelOffsets: { x: [3, 4], y2: [1, 2] }, axisLabelStyles: { x: { size: 14, italic: true, look: { family: "DejaVu Serif", color: "#cc0000", rot: 30, hide: true, rich: "<u>Field</u> (T)" } }, y: { bold: true, look: { rot: 0 } }, top: { bold: true, look: { family: "DejaVu Sans" } } },
    legendFont: { size: 13, bold: true }, moreLegends: [{ id: "legend2", at: [0.1, 0.2], title: "Second", look: { frameColor: "#336699", frameWidth: 1, bg: "#ffffee", bgOpacity: 0.8, columns: 2, family: "Georgia", color: "#112233", swatch: 2, gap: 0.5 }, rows: [2, 0] }], legendLook: { frameColor: "#336699", frameWidth: 2, bg: "#ffffee", bgOpacity: 0.5, columns: 2, family: "Georgia", color: "#112233", swatch: 3, gap: 1, hide: [1], order: [2, 0], rich: { 0: "<u>A</u>" } }, titleFont: { size: 20, italic: true, look: { family: "DejaVu Serif", color: "#116611", al: "r", dx: 5, dy: -3 } },
    axesParked: { xLim: [1, 2], yLim: [null, 9], xStep: 0.5, yStep: 2, xAxisLabel: "Time", yAxisLabel: "Voltage" },
    plotTemplate: "aps", showAxisBox: false, xReversed: true, exchangeXY: false, stackMode: true, insetMode: true, polarMode: true, statMode: true,
    inset: { x: [1, 2], y: [3, 4], yZoom: true, at: [0.1, 0.2, 0.3, 0.4], lines: false },
    // Origin gap audit 3 #15: one of each layer kind, every field non-default.
    layers: [
      {
        id: "L1", kind: "inset", at: [0.5, 0.1, 0.3, 0.25], mark: "linesymbol",
        curves: [{ datasetId: "d1", xKey: 0, yKey: 1, label: "D: b" }],
        x: { lim: [0, 2], scale: "log", label: "H (Oe)", step: 0.5 },
        y: { lim: null, scale: "linear", label: "dM/dH", step: null },
      },
      { id: "L2", kind: "image", at: [0.05, 0.05, 0.2, 0.2], src: "data:image/png;base64,iVBORw0KGgo=", name: "tem.png" },
      { id: "L3", kind: "table", at: [0.05, 0.6, 0.3, 0.2], rows: [["T", "Hc"], ["10", "120"]], header: false },
    ],
    statHideEmptyLevels: true, statShowGroupN: false, statShowSummary: true,
    statMarks: { box: { points: "none", jitterWidth: 0.5, sig: { source: { kind: "sheet", datasetId: "d1", a: 0, b: 2, p: 1 }, levels: [{ mark: "+", below: 0.1 }], showP: true, showNs: true } } },
    statPicks: {
      mode: "violin", dist: "logistic", bins: "scott", fit: "laplace", barStack: true,
      cols: { group: [0, "a"], group2: [2, "c"], value: [1, "b"], facet: [2, "c"], color: [0, "a"] },
    },
    xLim: [1, 2], yLim: [3, 4], xStep: 0.5, yStep: 2,
    xFmt: { mode: "sci", digits: 3, breaks: [[1, 2]], breakLook: { one: true, rows: [{ at: 1, gap: 5, share: 20, step: 0.1 }] } }, yFmt: { mode: "eng", digits: 1 }, y2Fmt: { mode: "fixed", digits: 4 },
    plotTitle: "Ti", xAxisLabel: "X", yAxisLabel: "Y",
    xKey: 0, yKeys: [1], groupKey: 2, facetKey: 2, y2Keys: [2],
    y2Lim: [5, 6], y2Scale: "log", y2Step: 1, y2AxisLabel: "Y2",
    yAxes: [{ lim: [1, 9], scale: "log", step: 2, fmt: { mode: "fixed", digits: 1, minor: 2 }, label: "Y3 title", color: "#aa3300" }], yAxisOf: { 1: 3, 5: 4 },
    refLines: [{ id: "r", axis: "x", value: 1 }],
    annotations: [{ id: "a", groupId: "g", x: 1, y: 2, text: "hi", axis: 1, size: 12, anchor: "data", frame: { fill: "#fff", pad: 2 } }],
    regionShades: [{ id: "s", x1: 0, y1: 0, x2: 1, y2: 1, fill: "#ff0000", axis: 1 }],
    shapes: [{ id: "sh", kind: "rect", x1: 0, y1: 0, x2: 1, y2: 1, anchor: "data", stroke: "#000", fill: "#111", opacity: 0.5, width: 2, dash: true }],
    seriesStyles: { 1: { color: "#123456", width: 3 } }, seriesRamp: { map: "plasma", reverse: true, order: "value" }, overlays: { line: { band: "prediction", level: 0.9 }, smoother: { span: 0.4 }, ellipse: { level: 0.68 } }, pointLabels: { key: 2, mode: "selected", topN: 7, avoid: { leaderDistance: 2.5, leaderWidth: 1.25, leaderDashed: true } }, seriesLabels: { 1: "lab" }, errKeys: { 1: 2 },
    seriesOrder: [1], hiddenChannels: [2],
    waterfall: 0.3, waterfallDx: 0.1, waterfallFill: true, plotFrame: { color: "#123456", width: 2 }, rowRange: { from: 20, to: 43 }, panelRowRanges: { "idx:0@d": { from: 3, to: 9 } }, panelViews: { "fig:fig-d-0@d": { xLim: [1, 5], yLog: true, yLim: [1, 100], xAxisLabel: "Q", fmt: { x: { digits: 3 } }, showGrid: false } }, panelFit: "window",
    pie: { startAngle: 30, clockwise: false, labelPlace: "beside", labelParts: ["name", "value"], size: 80, slices: { "a": { color: "#123456", pull: 10 } } },
    chart: { kind: "radar", counterClockwise: true, start: 30, scale: "own", rings: 4, labels: -1, tickLabels: "all" },
    polar: { clockwise: true, zero: 90, step: 30, rFrom: -1, rTo: 8, rStep: 3, rLog: false, rLabelAt: 0, unit: "rad", labelUnit: "rad" },
    pageSetup: { width: 5, height: 4, unit: "cm", margins: { left: 1, right: 1, top: 1, bottom: 1 }, aspectDerived: true, background: "#ffe4b5" },
  };
}

describe("PlotView: every field survives a document-backed window save/reopen", () => {
  it("the fixture really changes every field (a new PlotView field must be added here)", () => {
    const def = defaultPlotView();
    const view = everyFieldChanged();
    expect(Object.keys(view).sort()).toEqual(Object.keys(def).sort());
    for (const k of (Object.keys(def) as (keyof PlotView)[]).filter((k) => k !== "exchangeXY")) {
      expect(JSON.stringify(view[k]), k).not.toBe(JSON.stringify(def[k]));
    }
  });

  it("round-trips the view and the window chrome", () => {
    const view = everyFieldChanged();
    const document = createFigureDocument({
      id: "f1", name: "W", datasetId: "d1", view, groupKey: view.groupKey, facetKey: view.facetKey,
    });
    const win: PlotWindow = {
      id: "w1", kind: "plot", title: "W", datasetId: "d1", geometry: { x: 1, y: 2, w: 300, h: 200 },
      z: 3, winState: "maximized", view, document, bg: "light", linkGroup: 2, pinned: true,
    };
    const back = roundTrip({ datasets: [ds], plotWindows: [win], focusedWindowId: "w1" }).plotWindows[0];
    expect(back.view).toEqual(view);
    const { view: _v, document: _d, ...chrome } = win;
    expect(back).toMatchObject(chrome);
  });
});

describe("PlotView.exchangeXY (Plot > Exchange X-Y axes) survives a save/reopen", () => {
  const save = (view: PlotView) => {
    const document = createFigureDocument({ id: "f1", name: "W", datasetId: "d1", view, groupKey: null, facetKey: null });
    const win: PlotWindow = {
      id: "w1", kind: "plot", title: "W", datasetId: "d1", geometry: { x: 1, y: 2, w: 300, h: 200 },
      z: 1, winState: "normal", view, document, bg: "theme", linkGroup: null, pinned: false,
    };
    const loaded = roundTrip({ datasets: [ds], plotWindows: [win], focusedWindowId: "w1" });
    lastWarnings = loaded.migrationWarnings;
    return loaded.plotWindows[0];
  };
  let lastWarnings: string[] = [];

  it("an exchanged view reopens exchanged, in the window and in its figure document", () => {
    const back = save({ ...defaultPlotView(), exchangeXY: true, xScale: "log", xReversed: true });
    expect(back.view.exchangeXY).toBe(true);
    expect(back.document?.plot.view.exchangeXY).toBe(true);
    expect(back.view).toMatchObject({ xScale: "log", xReversed: true }); // each axis keeps its own state
  });

  it("an untitled graph is named by its position in the notice, not as an empty string", () => {
    const view = { ...defaultPlotView(), exchangeXY: true, insetMode: true };
    const win: PlotWindow = {
      id: "w1", kind: "plot", title: "", datasetId: "d1", geometry: { x: 1, y: 2, w: 300, h: 200 },
      z: 1, winState: "normal", view, bg: "theme", linkGroup: null, pinned: false,
    };
    const warnings = roundTrip({ datasets: [ds], plotWindows: [win], focusedWindowId: "w1" }).migrationWarnings;
    expect(warnings.join()).toMatch(/graph "Graph 1": Exchange X and Y axes was turned off/);
  });

  it("an editable figure that loses the exchange says so, by its name", () => {
    const doc = createFigureDocument({ id: "f9", name: "Fig A", datasetId: "d1", view: { ...defaultPlotView(), exchangeXY: true, insetMode: true }, groupKey: null, facetKey: null });
    const warnings = roundTrip({ datasets: [ds], editableFigures: [doc] } as never).migrationWarnings;
    expect(warnings.join()).toMatch(/figure "Fig A": Exchange X and Y axes was turned off/);
  });

  it("a file holding it beside an inset reopens un-exchanged, the inset kept (the pair is refused)", () => {
    const back = save({ ...defaultPlotView(), exchangeXY: true, insetMode: true });
    expect(lastWarnings.join()).toMatch(/graph "W": Exchange X and Y axes was turned off/); // never silent
    expect(back.view.exchangeXY).toBe(false);
    expect(back.document?.plot.view.exchangeXY).toBe(false);
    expect(back.view.insetMode).toBe(true);
  });
});

// The Stat Stage picks (`PlotView.statPicks`) were React state until
// 2026-10-01, so a .dwk written before then has no such key in any view.
describe("PlotView.statPicks: an older file without it opens as today", () => {
  const win = (view: PlotView): PlotWindow => ({
    id: "w1", kind: "plot", title: "W", datasetId: "d1", geometry: { x: 1, y: 2, w: 300, h: 200 },
    z: 1, winState: "normal", view, bg: "theme", linkGroup: null, pinned: false,
  });
  const savedDoc = (view: PlotView) =>
    JSON.parse(serializeWorkspace({ datasets: [ds], plotWindows: [win(view)] })) as {
      plotWindows: { view: Record<string, unknown> }[];
    };

  it("a saved view with no statPicks key reopens with the default (empty) picks", () => {
    const doc = savedDoc({ ...defaultPlotView(), statMode: true });
    expect("statPicks" in doc.plotWindows[0].view).toBe(true); // today's writer emits it
    delete doc.plotWindows[0].view.statPicks;
    const back = parseWorkspace(JSON.stringify(doc), VIEWPORT).plotWindows[0];
    expect(back.view.statPicks).toEqual({});
    expect(back.view.statMode).toBe(true);
  });

  it("graph layers are validated in full when a .dwk opens (review M4)", () => {
    const doc = savedDoc(defaultPlotView());
    doc.plotWindows[0].view.layers = [{ id: "a", kind: "inset", curves: {} }, 5, { id: "b", kind: "chart" }];
    const back = parseWorkspace(JSON.stringify(doc), VIEWPORT).plotWindows[0];
    expect(back.view.layers).toHaveLength(1);
    expect(back.view.layers[0]).toMatchObject({ id: "a", kind: "inset", curves: [] });
  });

  it("junk picks drop field by field; a malformed column ref drops the whole column set", () => {
    const doc = savedDoc(defaultPlotView());
    doc.plotWindows[0].view.statPicks = {
      mode: "pie", dist: "norm", bins: 7, fit: null, barStack: "yes",
      cols: { group: [0, "a"], group2: null, value: "b", facet: null, color: null },
    };
    const back = parseWorkspace(JSON.stringify(doc), VIEWPORT).plotWindows[0];
    expect(back.view.statPicks).toEqual({ dist: "norm", fit: null });
  });
});

describe("Dataset.fitSpec: the MAIN_PLAN #30 recipe survives save/reopen", () => {
  const recipe: FitSpec = {
    model: "gauss",
    xKey: null,
    yKey: 1,
    weight: { mode: "manual", errKey: 2 },
    params: [1, 2, 3],
    errors: [0.1, null, 0.3],
    R2: 0.99,
    RMSE: 0.25,
    AIC: 12.5,
    chiSqRed: 1.1,
    nFree: 2,
    exitFlag: 1,
    range: [0, 2],
    rowIds: [0, 2],
    sourceRowCount: 3,
    rowXFingerprint: "x1:2:0123456789abcdef",
    rowIdentityFingerprint: "r1:2:fedcba9876543210",
    nPoints: 3,
    fittedAt: "2026-01-01T00:00:00.000Z",
    recomputedAt: "2026-01-02T00:00:00.000Z",
    preprocessing: ["smooth", "bgPoly"],
    p0: [1, 1, 1],
    autoStart: [0, 2], // the starts the data chose: a Recalculate guesses them again
    lower: [0, null, 0],
    upper: [null, 5, 9],
    fixed: [false, true, false],
    uncertainty: "covariance",
  };

  it("keeps every recorded field (recompute replays p0/bounds/fixed; the Library shows recomputedAt)", () => {
    expect(roundTrip({ datasets: [{ ...ds, fitSpec: recipe }] }).datasets[0].fitSpec).toEqual(recipe);
  });

  it("a legacy {model}-only spec stays minimal — nothing is materialized", () => {
    expect(roundTrip({ datasets: [{ ...ds, fitSpec: { model: "line" } }] }).datasets[0].fitSpec)
      .toEqual({ model: "line" });
  });

  it("drops each malformed field on its own, keeping the rest", () => {
    const doc = JSON.parse(serializeWorkspace({ datasets: [ds] })) as { datasets: Record<string, unknown>[] };
    doc.datasets[0].fitSpec = {
      model: "gauss",
      range: [0, "x"],
      rowXFingerprint: "not-a-fingerprint",
      rowIdentityFingerprint: "also-not-a-fingerprint",
      nPoints: -3,
      fittedAt: 7,
      recomputedAt: "2026-01-02T00:00:00.000Z",
      preprocessing: ["smooth", 4],
      p0: [1, "2"],
      errors: [0.1, "bad"],
      R2: "high",
      RMSE: 0.2,
      AIC: null,
      chiSqRed: Number.POSITIVE_INFINITY,
      nFree: -1,
      lower: [0, null],
      upper: "none",
      fixed: [true, 1],
      uncertainty: "bootstrap",
    };
    expect(parseWorkspace(JSON.stringify(doc), VIEWPORT).datasets[0].fitSpec).toEqual({
      model: "gauss",
      recomputedAt: "2026-01-02T00:00:00.000Z",
      lower: [0, null],
      RMSE: 0.2,
    });
  });
});

describe("legacy FigureDoc: a frozen dataSnapshot reopens as numbers", () => {
  const snapshot = {
    time: [0, Number.NaN, 2],
    values: [[1, -0, 3], [4, Infinity, 6], [7, 8, -Infinity]],
    labels: ["a", "b", "c"],
    units: ["", "", ""],
    metadata: {},
  };
  const doc: FigureDoc = {
    id: "fd",
    name: "F",
    datasetId: "d1",
    live: false,
    dataSnapshot: snapshot,
    config: {
      xKey: null, yKeys: null, xScale: "linear", yScale: "linear", title: "", xLabel: "", yLabel: "",
      style: "s", fmt: "pdf", dpi: 300, overrides: null, seriesStyles: null,
    },
  };

  it("decodes the save boundary's NaN/±Infinity/-0 sentinels back to numbers", () => {
    const back = roundTrip({ datasets: [ds], figureDocs: [doc] }).figureDocs[0].dataSnapshot!;
    expect(back).toEqual(snapshot);
    expect(Object.is(back.values[0][1], -0)).toBe(true);
  });

  it("reads a pre-sentinel file's null cells as NaN", () => {
    const text = serializeWorkspace({ datasets: [ds], figureDocs: [doc] });
    const legacy = JSON.parse(text) as { figureDocs: { dataSnapshot: { time: unknown[] } }[] };
    legacy.figureDocs[0].dataSnapshot.time = [0, null, 2];
    const back = parseWorkspace(JSON.stringify(legacy), VIEWPORT).figureDocs[0].dataSnapshot!;
    expect(back.time).toEqual([0, Number.NaN, 2]);
  });
});

describe("snapshot window: the waterfall block layout survives save/reopen", () => {
  it("keeps payload.blockRows and payload.decimated", () => {
    const snapshot: FrozenPlotBundle = {
      payload: {
        data: [[0, 1, 0, 1], [1, 2, 3, 4]] as unknown as FrozenPlotBundle["payload"]["data"],
        series: [{ label: "y", unit: "" }],
        xLabel: "x",
        xUnit: "",
        blockRows: 2,
        decimated: true,
      },
      styleList: null,
      labelList: null,
      errorBars: [],
      plotted: [0],
      colorByColumns: [],
      hidden: null,
    };
    const win: PlotWindow = {
      id: "s1", kind: "snapshot", title: "S", datasetId: null, geometry: { x: 0, y: 0, w: 300, h: 200 },
      z: 1, winState: "normal", view: defaultPlotView(), bg: "theme", linkGroup: null, pinned: false, snapshot,
    };
    const back = roundTrip({ datasets: [ds], plotWindows: [win] }).plotWindows.find((w) => w.id === "s1")!;
    expect(back.snapshot!.payload.blockRows).toBe(2);
    expect(back.snapshot!.payload.decimated).toBe(true);
  });
});

// P2.8 residual (b): a blank limit side is "auto for that side" (half-open,
// `lib/axisLim.ts`). It must reopen half-open — a reader that only accepted a
// finite [lo, hi] pair dropped it to full auto, losing the typed side.
describe("half-open limits survive save/reopen", () => {
  const plotWin = (view: PlotView, extra: Partial<PlotWindow> = {}): PlotWindow => ({
    id: "w1", kind: "plot", title: "W", datasetId: "d1", geometry: { x: 1, y: 2, w: 300, h: 200 },
    z: 1, winState: "normal", view, bg: "theme", linkGroup: null, pinned: false, ...extra,
  });

  it("a window view's (and its document's) X/Y limits keep their auto side", () => {
    const view: PlotView = { ...defaultPlotView(), xLim: [null, 5], yLim: [2, null] };
    const document = createFigureDocument({ id: "f1", name: "W", datasetId: "d1", view });
    const back = roundTrip({ datasets: [ds], plotWindows: [plotWin(view, { document })], focusedWindowId: "w1" })
      .plotWindows[0];
    expect(back.view.xLim).toEqual([null, 5]);
    expect(back.view.yLim).toEqual([2, null]);
    expect(back.document?.plot.view.xLim).toEqual([null, 5]);
  });

  it("a map's colour limits keep their auto side", () => {
    const mapViews = { d1: { ...mapViewFor({}, "d1"), colorLimits: [null, 50] as [number | null, number | null] } };
    expect(roundTrip({ datasets: [ds], mapViews }).mapViews?.d1?.colorLimits).toEqual([null, 50]);
  });

  it("a pair with no finite side at all reopens as full auto", () => {
    const view = { ...defaultPlotView(), xLim: [null, null] } as unknown as PlotView;
    expect(roundTrip({ datasets: [ds], plotWindows: [plotWin(view)] }).plotWindows[0].view.xLim).toBeNull();
  });
});

// round three, finding 10: v0.61.0 clamps a saved pair to [0, 1], which put a right-aligned above legend off the plot's right
describe("a legend above its frame in a saved project", () => {
  const view = { ...everyFieldChanged(), exchangeXY: false, legendFrameXY: [1, -1] as [number, number], legendXY: null };
  const win = { id: "w1", kind: "plot", datasetId: "d1", title: "W", view } as unknown as Parameters<typeof serializeWorkspace>[0]["plotWindows"];
  const text = () => serializeWorkspace({ datasets: [ds], plotWindows: [win] } as unknown as Parameters<typeof serializeWorkspace>[0]);

  it("is written as a value an older app refuses, and read back as the pair", () => {
    const saved = JSON.parse(text()).plotWindows[0].view.legendFrameXY;
    expect(saved).toEqual([1, -1, 1]);
    expect(isRange(saved)).toBe(false); // v0.61.0's rule: its legend takes the nearest inside corner
    expect(legendXYOrNull(saved, true)).toEqual([1, -1]);
    expect(legendXYOrNull(saved)).toBeNull();
  });
});
