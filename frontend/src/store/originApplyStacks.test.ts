// Several stacked areas / stacked bars and a histogram of several columns
// (io/origin_project/opju_stack_series.py, opju_stat_plots.py): applying the
// imported figure through `applyOriginFigure` gives the view the gallery's
// own types build, on screen and in the export spec.

import { beforeAll, beforeEach, describe, expect, it, vi } from "vitest";

import { buildFigureSpecFromDocument } from "../lib/figureSpec";
import type { Dataset, DataStruct, OriginCurve } from "../lib/types";
import { liveWindowDocument } from "./liveWindowDocument";
import { loadOriginApplyLibs } from "./originApplyLibs";
import { useApp } from "./useApp";
import { mainWindow } from "./windowDefaults";

vi.mock("../components/overlays/ConfirmDialog", () => ({ askConfirm: vi.fn() }));

beforeAll(async () => {
  await loadOriginApplyLibs();
});

const book: DataStruct = {
  time: [1, 2, 3],
  values: [
    [10, 1, 3],
    [20, 2, 4],
    [30, 1, 5],
  ],
  labels: ["B", "C", "D"],
  units: ["", "", ""],
  metadata: { origin_book: "Book1", x_column_name: "A", origin_column_names: ["B", "C", "D"], column_designations: { A: "X", B: "Y", C: "Y", D: "Y" } },
};
const ds: Dataset = { id: "d1", name: "P:Book1", data: book };

const stack = (plotType: "stacked_area" | "stacked_bar"): OriginCurve[] =>
  ["B", "C", "D"].map((y) => ({ book: "Book1", x: "A", y, plotType, color: "#336699" }));
const hist = (...ys: string[]): OriginCurve[] => ys.map((y) => ({ book: "Book1", x: "", y, plotType: "histogram" }));

const rowless = (plotType: "half_violin" | "paired" | "ridgeline", ...ys: string[]): OriginCurve[] =>
  ys.map((y) => ({ book: "Book1", x: "", y, plotType }));

const entry = (id: string, curves: OriginCurve[]) => ({
  id, stem: "P", datasetId: "d1", siblingIds: ["d1"],
  figure: { name: id, x_from: 0, x_to: 4, x_log: false, y_from: 0, y_to: 60, y_log: false, n_curves: curves.length, annotations: [] as string[], curves },
});

const withFig = (e: ReturnType<typeof entry>, extra: Record<string, unknown>) => ({ ...e, figure: { ...e.figure, ...extra } });

beforeEach(() => {
  useApp.setState({
    datasets: [ds], activeId: null, history: [], future: [], macroSteps: [],
    xKey: null, yKeys: null, hiddenChannels: [], errKeys: {},
    plotWindows: [mainWindow(null, "w1")], focusedWindowId: "w1",
    originFigures: [
      entry("area", stack("stacked_area")),
      entry("bar", stack("stacked_bar")),
      entry("hist", hist("B", "C", "D")),
      entry("half", rowless("half_violin", "B", "C")),
      entry("pair", rowless("paired", "B", "C")),
      entry("ridge", rowless("ridgeline", "B", "C", "D")),
      withFig(entry("ridgeStyled", rowless("ridgeline", "B", "C", "D")), { show_legend: true, ridge: { legend: true, colors: ["#515151", "#f14040", "#1a6fdf"], overlap: 2, title: "Shown" } }),
      withFig(entry("ridgeBad", rowless("ridgeline", "B", "C", "D")), { ridge: { colors: ["red", 3], overlap: -1, title: "" } }),
      entry("marg", [{ book: "Book1", x: "A", y: "B", plotType: "marginal", xRecorded: true }]),
      entry("marg2", [{ book: "Book1", x: "C", y: "B", plotType: "marginal", xRecorded: true }]),
      entry("marg3", [{ book: "Book1", x: "Z", y: "B", plotType: "marginal", xRecorded: true }]),
      withFig(entry("margBins", [{ book: "Book1", x: "A", y: "B", plotType: "marginal", xRecorded: true }]), { bin_x: { width: 0.5, start: -2.5 }, bin_y: { width: 0.5, start: -3.5 } }),
      withFig(entry("margBox", [{ book: "Book1", x: "A", y: "B", plotType: "marginal", xRecorded: true }]), { marginal_strip: "box" }),
      withFig(entry("margBoxHist", [{ book: "Book1", x: "A", y: "B", plotType: "marginal", xRecorded: true }]), { marginal_strip: "box", marginal_strip_right: "histogram", bin_y: { width: 0.5, start: -3 } }),
      withFig(entry("margHistBox", [{ book: "Book1", x: "A", y: "B", plotType: "marginal", xRecorded: true }]), { marginal_strip: "histogram", marginal_strip_right: "box", bin_x: { width: 0.5, start: -2.5 } }),
      withFig(entry("margBoxHistNoBins", [{ book: "Book1", x: "A", y: "B", plotType: "marginal", xRecorded: true }]), { marginal_strip: "box", marginal_strip_right: "histogram" }),
      withFig(entry("margHalf", [{ book: "Book1", x: "A", y: "B", plotType: "marginal", xRecorded: true }]), { bin_x: { width: 0.5, start: -2.5 } }),
      withFig(entry("qq", [{ book: "Book1", x: "", y: "C", plotType: "qq" }]), { qq: { orientation: "data", line: "moment", band: { method: "wald", level: 0.95 }, stats: ["mean", "sd", "n", "ad", "p"] } }),
      entry("qqBare", [{ book: "Book1", x: "", y: "D", plotType: "qq" }]),
      entry("qqNoCol", [{ book: "Book1", x: "", y: "Z", plotType: "qq" }]),
    ],
  });
});

describe("applyOriginFigure: stacked series and several-column histograms", () => {
  it("several stacked areas stack, filled, in plot order (screen and export)", () => {
    useApp.getState().applyOriginFigure("area");
    const s = useApp.getState();
    expect(s.yKeys).toEqual([0, 1, 2]);
    for (const k of [0, 1, 2]) expect(s.seriesStyles[k]).toMatchObject({ fill: "under", stack: true, color: "#336699" });
    const win = s.plotWindows.find((w) => w.id === s.focusedWindowId)!;
    const spec = buildFigureSpecFromDocument(liveWindowDocument(s, win)!, ds, "P");
    expect(JSON.stringify(spec.series_styles)).toContain('"stack":true');
  });

  it("several stacked bars stack sideways", () => {
    useApp.getState().applyOriginFigure("bar");
    const s = useApp.getState();
    for (const k of [0, 1, 2]) expect(s.seriesStyles[k]).toMatchObject({ bars: "horizontal", stack: true });
  });

  it("a histogram of several columns opens the Stat Stage with the rest as + columns", () => {
    useApp.getState().applyOriginFigure("hist");
    const s = useApp.getState();
    expect(s.statMode).toBe(true);
    expect(s.statPicks.mode).toBe("histogram");
    expect(s.statPicks.cols?.value).toEqual([0, "B"]);
    expect(s.statPicks.histCols).toEqual([1, 2]);
  });

  it("a half violin page opens the Stat Stage half violin, one half per column", () => {
    useApp.getState().applyOriginFigure("half");
    const s = useApp.getState();
    expect(s.statMode).toBe(true);
    expect(s.statPicks).toMatchObject({ mode: "sideviolin", violinSide: "half" });
    expect(s.statPicks.cols?.value).toEqual([0, "B"]);
    expect(s.statPicks.cols?.group).toBeNull();
    expect(s.yKeys).toEqual([0, 1]); // the two plotted columns are the two halves
  });

  it("a before-after page opens the Stat Stage paired plot, B before C", () => {
    useApp.getState().applyOriginFigure("pair");
    const s = useApp.getState();
    expect(s.statMode).toBe(true);
    expect(s.statPicks).toMatchObject({ mode: "paired", pairedCi: false, histCols: [1] });
    expect(s.statPicks.cols?.value).toEqual([0, "B"]);
  });

  it("a ridgeline page opens the Stat Stage ridgeline, one ridge per plotted column", () => {
    useApp.getState().applyOriginFigure("ridge");
    const s = useApp.getState();
    expect(s.statMode).toBe(true);
    expect(s.statPicks).toMatchObject({ mode: "ridgeline", ridgeOverlap: 1, ridgeBw: "scott" });
    expect(s.statPicks.cols?.group).toBeNull();
    expect(s.yKeys).toEqual([0, 1, 2]);
  });

  it("a ridgeline page's decoded overlap, legend, colours and shown title reach the stage (F-241 to F-243)", () => {
    useApp.getState().applyOriginFigure("ridgeStyled");
    expect(useApp.getState().statPicks).toMatchObject({
      mode: "ridgeline", ridgeOverlap: 2,
      dist2Extra: { ridgeColors: ["#515151", "#f14040", "#1a6fdf"], ridgeLegend: true, ridgeTitle: "Shown" },
    });
  });

  it("a malformed ridge block maps nothing: the stage's defaults stand", () => {
    useApp.getState().applyOriginFigure("ridgeBad");
    const s = useApp.getState();
    expect(s.statPicks).toMatchObject({ mode: "ridgeline", ridgeOverlap: 1 });
    // the block's own fields map nothing (no colours, legend or title); the layer's Y pair is the value window (F-325)
    expect(s.statPicks.dist2Extra).toEqual({ ridgeMin: 0, ridgeMax: 60 });
  });

  it("a scatter with marginal histograms opens the Stat Stage marginal plot of its X and Y", () => {
    useApp.getState().applyOriginFigure("marg");
    const s = useApp.getState();
    expect(s.statMode).toBe(true);
    expect(s.statPicks).toMatchObject({ mode: "marginal", marginal: "histogram" });
    expect(s.statPicks.cols?.value).toEqual([0, "B"]); // Y is the value; X is the dataset's own X column
    expect(s.statPicks.histCols).toBeUndefined();
  });

  it("a marginal page whose file carries the strips' bins opens with that bin width on both axes (F-160)", () => {
    useApp.getState().applyOriginFigure("margBins");
    expect(useApp.getState().statPicks).toMatchObject({
      mode: "marginal", dist2Extra: { binX: { width: 0.5, start: -2.5 }, binY: { width: 0.5, start: -3.5 } },
    });
    // a page without them (or with only one strip's) keeps the bin rule: never half Origin's bins
    useApp.setState({ statMode: false, statPicks: {} });
    useApp.getState().applyOriginFigure("margHalf");
    expect(useApp.getState().statPicks.dist2Extra).toBeUndefined();
    useApp.setState({ statMode: false, statPicks: {} });
    useApp.getState().applyOriginFigure("marg");
    expect(useApp.getState().statPicks.dist2Extra).toBeUndefined();
  });

  it("a marginal page with box strips opens the box marginal on Origin's averaging quartile rule (F-894)", () => {
    useApp.getState().applyOriginFigure("margBox");
    expect(useApp.getState().statPicks).toMatchObject({ mode: "marginal", marginal: "box", dist2Extra: { boxQuantile: "avg" } });
    expect(useApp.getState().statPicks.dist2Extra?.binX).toBeUndefined();
  });

  it("a box strip beside a histogram strip opens with a kind each, Origin's quartile rule and only the histogram's bins (F-899)", () => {
    useApp.getState().applyOriginFigure("margBoxHist");
    expect(useApp.getState().statPicks).toMatchObject({ mode: "marginal", marginal: "box", dist2Extra: { boxQuantile: "avg", kindRight: "histogram", binY: { width: 0.5, start: -3 } } });
    expect(useApp.getState().statPicks.dist2Extra?.binX).toBeUndefined();
    useApp.setState({ statMode: false, statPicks: {} });
    useApp.getState().applyOriginFigure("margHistBox");
    expect(useApp.getState().statPicks).toMatchObject({ mode: "marginal", marginal: "histogram", dist2Extra: { boxQuantile: "avg", kindRight: "box", binX: { width: 0.5, start: -2.5 } } });
    expect(useApp.getState().statPicks.dist2Extra?.binY).toBeUndefined();
    useApp.setState({ statMode: false, statPicks: {} });
    useApp.getState().applyOriginFigure("margBoxHistNoBins"); // the histogram strip's bins unread: the named rule, never half Origin's
    expect(useApp.getState().statPicks.dist2Extra).toEqual({ boxQuantile: "avg", kindRight: "histogram" });
  });

  it("a marginal plot against another column keeps it as the strip's X; an unknown X is not opened", () => {
    useApp.getState().applyOriginFigure("marg2");
    expect(useApp.getState().statPicks).toMatchObject({ mode: "marginal", histCols: [1] });
  });

  it("a marginal plot whose X column is not in the book is not opened as one", () => {
    useApp.setState({ statMode: false, statPicks: {} });
    useApp.getState().applyOriginFigure("marg3");
    expect(useApp.getState().statPicks.mode).not.toBe("marginal");
  });
});

describe("a normal Q-Q page (F-170)", () => {
  it("opens the Stat Stage Q-Q of its column with Origin's axis, line and band", () => {
    useApp.getState().applyOriginFigure("qq");
    const s = useApp.getState();
    expect(s.statMode).toBe(true);
    expect(s.statPicks).toMatchObject({ mode: "qq", dist: "norm", dist2Extra: { qq: { orientation: "data", line: "moment", band: { method: "wald", level: 0.95 }, stats: ["mean", "sd", "n", "ad", "p"] } } });
    expect(s.statPicks.cols?.value).toEqual([1, "C"]);
  });

  it("a page without the options opens the plain Q-Q; a column the book lacks is not opened", () => {
    useApp.getState().applyOriginFigure("qqBare");
    expect(useApp.getState().statPicks).toMatchObject({ mode: "qq" });
    expect(useApp.getState().statPicks.dist2Extra).toBeUndefined();
    useApp.setState({ statMode: false, statPicks: {} });
    useApp.getState().applyOriginFigure("qqNoCol");
    expect(useApp.getState().statPicks.mode).not.toBe("qq");
  });
});

describe("a page Origin draws no legend on (F-149)", () => {
  it("hides the legend, and the next figure shows it again", () => {
    useApp.setState({
      originFigures: [
        { ...entry("nolegend", hist("B")), figure: { ...entry("nolegend", hist("B")).figure, show_legend: false } },
        entry("plain", hist("B")),
      ],
      showLegend: true,
    });
    useApp.getState().applyOriginFigure("nolegend");
    expect(useApp.getState().showLegend).toBe(false);
    useApp.getState().applyOriginFigure("plain");
    expect(useApp.getState().showLegend).toBe(true);
  });
});

describe("an applied CDF page keeps the titles the file holds (pass 25 C2)", () => {
  // Pass 25 read "B" and "cumulative proportion" off the Stat Stage's CDF mode, drawn from the raw column
  // (no Origin figure applied, so no titles to carry). The APPLIED page is a pre-step line plot and
  // must carry the file's X / Percent axis titles and the plot title, with no legend.
  const cdf = (extra: Record<string, unknown> = {}) =>
    withFig(entry("cdf", [{ book: "Book1", x: "B", y: "C", plotType: "step_pre" }]), {
      x_title: "X", y_title: "Percent", plot_title: "CDF Plot of B", show_legend: false, ...extra,
    });

  it("sets the axis titles, the plot title and the hidden legend", () => {
    useApp.setState({ originFigures: [cdf()], showLegend: true, plotTitle: "", xAxisLabel: "", yAxisLabel: "", statMode: false });
    useApp.getState().applyOriginFigure("cdf");
    const s = useApp.getState();
    expect([s.xAxisLabel, s.yAxisLabel, s.plotTitle, s.showLegend]).toEqual(["X", "Percent", "CDF Plot of B", false]);
    expect(s.statMode).toBe(false); // a step line, not the Stat Stage's CDF (which would label itself from the column)
  });
});
