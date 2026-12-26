import { act, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";

import type { AnalysisResult } from "../../../lib/analysisResult";
import type { Dataset } from "../../../lib/types";

const { rerun, recalculate, recalculateFit, sendReport, copyInline, exportInline, reportInline } = vi.hoisted(() => ({
  rerun: vi.fn(), recalculate: vi.fn(), recalculateFit: vi.fn(), sendReport: vi.fn(), copyInline: vi.fn(), exportInline: vi.fn(), reportInline: vi.fn(),
}));
vi.mock("../../../store/signalWorksheetCommand", () => ({ createSignalWorksheetFromApp: rerun }));
vi.mock("../../../store/analysisResultActions", async (importOriginal) => ({
  ...(await importOriginal<typeof import("../../../store/analysisResultActions")>()),
  recalculateAnalysisResult: recalculate,
  recalculateFitAnalysisResult: recalculateFit,
  sendAnalysisResultPlotToReport: sendReport,
  copyAnalysisInlineTables: copyInline,
  exportAnalysisInlineTables: exportInline,
  sendAnalysisInlineTableToReport: reportInline,
}));
vi.mock("../../overlays/ConfirmDialog", () => ({ askConfirm: vi.fn() }));
vi.mock("../../overlays/ParamDialog", () => ({ askParams: vi.fn() }));
vi.mock("../../overlays/ToolWindow", () => ({
  default: ({ title, children }: { title: string; children: React.ReactNode }) => <section aria-label={title}>{children}</section>,
}));

import AnalysisResultPanel from "./AnalysisResultPanel";
import { fitAnalysisResult } from "../../../lib/fitAnalysisResult";
import { reflectivityFitAnalysisResult } from "../../../lib/reflFitAnalysisResult";
import { statisticalTestAnalysisResult } from "../../../lib/statisticalTestAnalysisResult";
import { distributionAnalysisResult } from "../../../lib/distributionAnalysisResult";
import { fitYByXAnalysisResult } from "../../../lib/fitYByXAnalysisResult";
import { variabilityAnalysisResult } from "../../../lib/variabilityAnalysisResult";
import { outlierScreeningAnalysisResult } from "../../../lib/outlierScreeningAnalysisResult";
import { multivariateAnalysisResult } from "../../../lib/multivariateAnalysisResult";
import { williamsonHallAnalysisResult } from "../../../lib/williamsonHallAnalysisResult";
import { DEFAULT_PARAMS, DEFAULT_SELECTION } from "../../../lib/statsTests";
import { publishFitResult } from "../../../store/peakTables";
import { useStatsTestsStore } from "../../../store/statsTests";
import { useDistributionRequestStore } from "../../../store/distribution";
import { useFitYByXStore } from "../../../store/fitYByX";
import { useVariabilityStore } from "../../../store/variability";
import { useOutlierScreeningStore } from "../../../store/outlierScreening";
import { useMultivarStore } from "../../../store/multivar";
import { useWilliamsonHallRequestStore } from "../../../store/williamsonHall";
import { useApp } from "../../../store/useApp";
import { encodeRecord } from "../reflectivity/reflFitRecord";
import { makeDataset, makeRecord } from "../reflectivity/reflFit.testkit";

const appState = useApp.getState;

const source: Dataset = {
  id: "source",
  name: "Raw trace",
  data: { time: [0, 1], values: [[1], [2]], labels: ["Signal"], units: ["V"], metadata: { xLabel: "Time" } },
};
const output: Dataset = {
  id: "output",
  name: "Smoothed trace",
  data: { time: [0, 1], values: [[1.1], [1.9]], labels: ["Signal"], units: ["V"], metadata: { xLabel: "Time" } },
  derivedFrom: { datasetId: "source", pipeline: "Smooth" },
  analysisRecipe: {
    kind: "signal-correction", version: 1, operation: "Smooth", xUnit: "s",
    channels: [{ index: 0, label: "Signal", unit: "V" }],
    params: { signalChannels: [0], smoothEnabled: true, smoothMethod: "moving", smoothWindow: 2 },
  },
};
const result: AnalysisResult = {
  version: 1,
  id: "result",
  name: "Smooth · Raw trace",
  producer: { id: "signal-processing", label: "Signal Processing", version: 1 },
  sources: [{ datasetId: "source", role: "input" }],
  outputs: [{ datasetId: "output", role: "linked-worksheet" }],
  selection: { datasetId: "source", channels: [{ index: 0, label: "Signal", unit: "V" }] },
  settingsRef: { datasetId: "output", field: "analysisRecipe" },
  tableRefs: [{ datasetId: "output", label: "Smoothed trace" }],
  plotBindings: [{ datasetId: "output", channels: [0] }],
  warnings: [],
  createdAt: "2026-10-08T00:00:00Z",
};

beforeEach(() => {
  vi.clearAllMocks();
  rerun.mockResolvedValue("copy");
  useStatsTestsStore.setState({ open: false, request: null });
  useDistributionRequestStore.setState({ request: null });
  useFitYByXStore.setState({ open: false, request: null });
  useVariabilityStore.setState({ open: false, request: null });
  useOutlierScreeningStore.setState({ open: false, request: null });
  useMultivarStore.setState({ open: false, request: null });
  useWilliamsonHallRequestStore.setState({ request: null });
  useApp.setState({
    datasets: [source, output],
    activeId: "source",
    analysisResults: [result],
    openAnalysisResultId: "result",
    staleDatasets: [],
    history: [],
    future: [],
    quickFigureBuilderDatasetId: null,
    quickFigureBuilderSeed: null,
    editableFigures: [],
    plotWindows: [],
    focusedWindowId: null,
    yKeys: null,
    stageTab: "worksheet",
  });
});

describe("AnalysisResultPanel", () => {
  it("forces the late-activate race: a worksheet picked before a rerun finishes stays picked", async () => {
    let release = () => {};
    const held = new Promise<void>((resolve) => (release = resolve));
    rerun.mockImplementation(async () => {
      useApp.getState().addDataset({ ...output, id: "copy" }); // as the real command: added, so active
      await held;
      return "copy";
    });
    render(<AnalysisResultPanel />);
    fireEvent.click(screen.getByRole("button", { name: "Rerun as new" }));
    await waitFor(() => expect(useApp.getState().activeId).toBe("copy"));
    act(() => useApp.getState().setActive("source"));
    await act(async () => release());
    expect(useApp.getState().activeId).toBe("source");
  });

  it("opens a durable result with overview, tabular output, and provenance", () => {
    render(<AnalysisResultPanel />);
    expect(screen.getByText("Current")).toBeInTheDocument();
    expect(screen.getByText("Raw trace")).toBeInTheDocument();
    fireEvent.click(screen.getByRole("tab", { name: "Table" }));
    expect(screen.getByRole("columnheader", { name: "Time" })).toBeInTheDocument();
    expect(screen.getByText("1.9")).toBeInTheDocument();
    fireEvent.click(screen.getByRole("tab", { name: "Provenance" }));
    expect(screen.getByText("output.analysisRecipe")).toBeInTheDocument();
  });

  it("opens the exact saved reflectivity fit from its durable result", () => {
    const base = makeRecord({ id: "rfit-selected", seq: 7 }, ["xrr", "other"]);
    const record = { ...base, request: {
      ...base.request,
      channels: base.request.channels.map((channel) => ({ ...channel, digest: "" })),
    } };
    // A partially restored project can retain the shared record on only one
    // of its channels. Opening must target the worksheet that actually owns
    // the record rather than the first merely-present source.
    const datasets = [makeDataset("xrr"), makeDataset("other", [encodeRecord(record)])];
    const reflectivityResult = reflectivityFitAnalysisResult(encodeRecord(record), datasets)!;
    useApp.setState({
      datasets,
      activeId: "xrr",
      analysisResults: [reflectivityResult],
      openAnalysisResultId: reflectivityResult.id,
      reflectivityFitRecordId: null,
      stageTab: "worksheet",
    });

    render(<AnalysisResultPanel />);
    expect(screen.getByText("Current")).toBeInTheDocument();
    expect(screen.getByText("Reflectivity Fit")).toBeInTheDocument();
    expect(screen.queryByText(/Rerun as new keeps/)).not.toBeInTheDocument();
    fireEvent.click(screen.getByRole("tab", { name: /Diagnostics/ }));
    expect(screen.getByText(/parameters ended on a bound/)).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: "Open fit workbench" }));

    expect(useApp.getState()).toMatchObject({
      activeId: "other",
      stageTab: "reflectometry",
      reflectivityFitRecordId: "rfit-selected",
      openAnalysisResultId: null,
    });
  });

  it("Open worksheet leaves the result workspace on the requested table", () => {
    useApp.setState({ stageTab: "plot" });
    const before = useApp.getState().activeId;
    render(<AnalysisResultPanel />);
    fireEvent.click(screen.getByRole("tab", { name: "Table" }));
    fireEvent.click(within(screen.getByRole("tabpanel")).getByRole("button", { name: "Open worksheet" }));
    // An explicit open: the output shows through the worksheet override and the active dataset stays.
    expect(useApp.getState()).toMatchObject({ activeId: before, worksheetId: "output", stageTab: "worksheet", openAnalysisResultId: null });
  });

  it("shows the selection from the output's recipe (the authority), not a stale envelope copy", () => {
    // bindSignalRecipe rewrites output.analysisRecipe when source columns are
    // renamed/rebound; the overview must follow it (PR #554 review).
    const rebound = {
      ...output,
      analysisRecipe: {
        ...output.analysisRecipe!,
        channels: [{ index: 0, label: "Rebound", unit: "V" }],
        params: { ...(output.analysisRecipe as { params: object }).params, xTrimMin: 0.25, xTrimMax: 0.75 },
      },
    } as Dataset;
    useApp.setState({ datasets: [source, rebound] });
    render(<AnalysisResultPanel />);
    expect(screen.getByText("Rebound")).toBeInTheDocument();
    expect(screen.queryByText("Signal")).not.toBeInTheDocument();
    expect(screen.getByText("0.25 to 0.75")).toBeInTheDocument();
  });

  it("supports standard arrow-key navigation between result tabs", () => {
    render(<AnalysisResultPanel />);
    const overview = screen.getByRole("tab", { name: "Overview" });
    overview.focus();
    fireEvent.keyDown(overview, { key: "ArrowRight" });
    expect(screen.getByRole("tab", { name: "Table" })).toHaveAttribute("aria-selected", "true");
    expect(screen.getByRole("columnheader", { name: "Time" })).toBeInTheDocument();
  });

  it("shows recorded figure bindings and opens the editable figure workflow", async () => {
    render(<AnalysisResultPanel />);
    fireEvent.click(screen.getByRole("tab", { name: "Figures" }));
    expect(screen.getByRole("img", { name: "Preview of Smoothed trace" })).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: "Build figure" }));
    await waitFor(() => expect(useApp.getState().quickFigureBuilderDatasetId).toBe("output"));
    expect(useApp.getState().quickFigureBuilderSeed?.yKeys).toEqual([0]);
    expect(useApp.getState().openAnalysisResultId).toBeNull();
    expect(useApp.getState()).toMatchObject({ activeId: "source", yKeys: null, stageTab: "worksheet" });
    expect(useApp.getState().history).toEqual([]);
  });

  it("seeds Build figure with only the result's recorded series", async () => {
    const multi = {
      ...output,
      data: { ...output.data, values: [[1, 10], [2, 20]], labels: ["Other", "Result"], units: ["V", "V"] },
    };
    useApp.setState({
      datasets: [source, multi],
      analysisResults: [{ ...result, plotBindings: [{ datasetId: "output", channels: [1] }] }],
    });
    render(<AnalysisResultPanel />);
    fireEvent.click(screen.getByRole("tab", { name: "Figures" }));
    fireEvent.click(screen.getByRole("button", { name: "Build figure" }));
    await waitFor(() => expect(useApp.getState().quickFigureBuilderDatasetId).toBe("output"));
    expect(useApp.getState().quickFigureBuilderSeed).toMatchObject({ yKeys: [1], ignoredKeys: [0] });
  });

  it("duplicates the result with a separate linked output and guards repeated clicks", async () => {
    render(<AnalysisResultPanel />);
    const button = screen.getByRole("button", { name: "Duplicate" });
    fireEvent.click(button);
    fireEvent.click(button);
    await waitFor(() => expect(useApp.getState().analysisResults).toHaveLength(2));
    expect(useApp.getState().datasets).toHaveLength(3);
    expect(useApp.getState().analysisResults[1].outputs[0].datasetId).not.toBe("output");
  });

  it("guards repeated Add to report clicks while the first send is pending", async () => {
    let finish!: (value: boolean) => void;
    sendReport.mockImplementation(() => new Promise((resolve) => { finish = resolve; }));
    render(<AnalysisResultPanel />);
    fireEvent.click(screen.getByRole("tab", { name: "Figures" }));
    const button = screen.getByRole("button", { name: "Add to report…" });
    fireEvent.click(button);
    await waitFor(() => expect(screen.getByRole("button", { name: "Duplicate" })).toBeDisabled());
    fireEvent.click(button);
    expect(sendReport).toHaveBeenCalledTimes(1);
    finish(true);
    await waitFor(() => expect(screen.getByRole("button", { name: "Add to report…" })).not.toBeDisabled());
  });

  it("Recalculate runs this result's own recompute, never the project-wide recalcNow", async () => {
    const recalcNow = vi.fn(async () => {});
    useApp.setState({ recalcNow });
    recalculate.mockImplementation(async () => {
      useApp.setState({ status: "recalculated Smooth · Raw trace" });
      return true;
    });
    render(<AnalysisResultPanel />);
    fireEvent.click(screen.getByRole("button", { name: "Recalculate" }));
    await waitFor(() => expect(appState().status).toBe("recalculated Smooth · Raw trace"));
    expect(recalculate).toHaveBeenCalledWith("result");
    expect(recalcNow).not.toHaveBeenCalled();
  });

  it("keeps a broken result inspectable and disables actions that require missing data", () => {
    useApp.setState({ datasets: [], analysisResults: [{ ...result, warnings: ["Saved warning"] }] });
    render(<AnalysisResultPanel />);
    expect(screen.getByText("Incomplete")).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Open worksheet" })).toBeDisabled();
    expect(screen.getByRole("button", { name: "Recalculate" })).toBeDisabled();
    fireEvent.click(screen.getByRole("tab", { name: /Diagnostics/ }));
    expect(screen.getByText("Saved warning")).toBeInTheDocument();
    expect(screen.getByText(/Source worksheet source is missing/)).toBeInTheDocument();
  });

  it("presents a source-only peak result with its fitted values and an Edit / Re-fit path", () => {
    useApp.setState({ datasets: [source], activeId: "source", analysisResults: [], openAnalysisResultId: null });
    publishFitResult("source", {
      peaks: [{ center: 31.2, fwhm: 0.18, height: 120, bg: 4, eta: null, area: 23, status: "fitted", model: "Gaussian" }],
      bgCoeffs: [4], R2: 0.998, rmse: 0.2, nPeaks: 1, model: "Gaussian",
    }, "simultaneous", { bgDegree: 0, linkMode: "None", constrain: false, xKey: null, yKey: 0 });
    useApp.setState({ openAnalysisResultId: "analysis-peaks-source", peaksOpen: false });

    render(<AnalysisResultPanel />);
    expect(screen.getByText("Current")).toBeInTheDocument();
    expect(screen.getByText("1 total · 0 excluded")).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "Recalculate" })).not.toBeInTheDocument();
    fireEvent.click(screen.getByRole("tab", { name: "Table" }));
    // A legacy fit measured no σ: the header promises none (UX audit 9 #3).
    expect(screen.getByRole("columnheader", { name: "Center" })).toBeInTheDocument();
    expect(screen.queryByRole("columnheader", { name: "Center ± 1σ" })).not.toBeInTheDocument();
    expect(screen.getByText("31.2")).toBeInTheDocument();

    fireEvent.click(screen.getByRole("tab", { name: "Figures" }));
    expect(screen.getByText(/plot the recorded source curve;/)).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Build source figure" })).toBeInTheDocument();

    fireEvent.click(screen.getByRole("button", { name: "Edit / Re-fit…" }));
    expect(useApp.getState()).toMatchObject({ activeId: "source", stageTab: "plot", peaksOpen: true, openAnalysisResultId: null });
  });

  it("states a polished peak fit's quality beside the freshness badge, and its ± 1σ", () => {
    useApp.setState({ datasets: [source], activeId: "source", analysisResults: [], openAnalysisResultId: null });
    publishFitResult("source", {
      peaks: [{ center: 31.2, fwhm: 0.18, height: 120, bg: 4, eta: null, area: 23, status: "fitted(global)",
        model: "Lorentzian", centerErr: 0.0123, fwhmErr: 0.01, heightErr: 2, areaErr: 1, etaErr: null }],
      bgCoeffs: [4], R2: 0.941639, rmse: 100, nPeaks: 1, model: "Lorentzian",
      solver: "nelder-mead+trf", converged: true, noiseSigma: 12,
    }, "simultaneous", { bgDegree: 0, linkMode: "None", constrain: false, xKey: null, yKey: 0 });
    useApp.setState({ openAnalysisResultId: "analysis-peaks-source", peaksOpen: false });

    render(<AnalysisResultPanel />);
    // "Current" is freshness only; the fit's own verdict is a separate, warn-toned row.
    expect(screen.getByText("Current")).toBeInTheDocument();
    expect(screen.getByText(/^Poor fit \(RMSE over 3× noise\)/).closest("[data-fit-status]"))
      .toHaveAttribute("data-fit-status", "warn");
    fireEvent.click(screen.getByRole("tab", { name: "Table" }));
    expect(screen.getByRole("columnheader", { name: "Center ± 1σ" })).toBeInTheDocument();
    expect(screen.getByText("31.200 ± 0.012")).toBeInTheDocument();
  });

  it("keeps statistical interpretation and tables inspectable and flags edited source data", async () => {
    const stat = statisticalTestAnalysisResult(
      "stat", source, "anderson", { ...DEFAULT_SELECTION, x: 0 }, DEFAULT_PARAMS, ["Signal"],
      { sentence: "Signal is consistent with a normal distribution.", tables: [{ title: "Statistics", columns: ["statistic", "value"], rows: [["A²", 0.2]] }] },
      "2026-10-10T00:00:00Z",
    );
    const edited = { ...source, data: { ...source.data, values: [[1], [99]] } };
    useApp.setState({ datasets: [source], analysisResults: [stat], openAnalysisResultId: stat.id });
    exportInline.mockReturnValue(true);
    reportInline.mockResolvedValue(true);

    render(<AnalysisResultPanel />);
    expect(screen.getByText("Current")).toBeInTheDocument();
    expect(screen.getByText("Signal is consistent with a normal distribution.")).toBeInTheDocument();
    fireEvent.click(screen.getByRole("tab", { name: "Table" }));
    expect(screen.getByRole("cell", { name: "A²" })).toBeInTheDocument();
    const exportButton = screen.getByRole("button", { name: "Export all tables…" });
    fireEvent.click(exportButton);
    expect(exportButton).toBeDisabled();
    await waitFor(() => expect(exportButton).toBeEnabled());
    expect(exportInline).toHaveBeenCalledWith("stat", undefined, stat.tables);
    expect(screen.getByRole("button", { name: "Add summary to report" }).getAttribute("title")).toMatch(/Adds only the “.+” table/);
    fireEvent.click(screen.getByRole("button", { name: "Add summary to report" }));
    await waitFor(() => expect(screen.getByRole("button", { name: "Add summary to report" })).toBeEnabled());
    expect(reportInline).toHaveBeenCalledWith("stat");
    useApp.setState({ datasets: [edited] });
    expect(await screen.findByText("Out of date")).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Add summary to report" })).toBeDisabled();
    fireEvent.click(screen.getByRole("tab", { name: /Diagnostics/ }));
    expect(screen.getByText(/source data changed after this statistical test/)).toBeInTheDocument();
  });

  it("never reads a pending, unfingerprinted, or source-dropped statistical result as Current", () => {
    const stat = statisticalTestAnalysisResult(
      "stat", source, "anderson", { ...DEFAULT_SELECTION, x: 0 }, DEFAULT_PARAMS, ["Signal"],
      { sentence: "s", tables: [{ columns: ["statistic", "value"], rows: [["A²", 0.2]] }] },
    );
    const pending = { ...source, pending: { kind: "path", path: "p", book: "b" } } as unknown as Dataset;
    const { sourceFingerprint: _unused, ...unfingerprinted } = stat;
    const cases: [AnalysisResult, Dataset[], string, boolean, RegExp][] = [
      [{ ...stat, stale: true }, [pending], "Pending", false, /Load the full source worksheet/],
      [unfingerprinted, [source], "Out of date", false, /has no source fingerprint/],
      [{ ...stat, sources: [] }, [source], "Source missing", true, /no longer references its source/],
    ];
    for (const [item, datasets, status, editDisabled, diagnostic] of cases) {
      useApp.setState({ datasets, analysisResults: [item], openAnalysisResultId: item.id });
      const { unmount } = render(<AnalysisResultPanel />);
      expect(screen.getByText(status, { selector: ".qz-analysis-status" })).toBeInTheDocument();
      expect(screen.getByRole("button", { name: "Add summary to report" })).toBeDisabled();
      // Stale + bindable reopens for review; source-missing cannot.
      expect(screen.getByRole("button", { name: /^(Edit \/ rerun|Review and rerun)…$/ }).hasAttribute("disabled")).toBe(editDisabled);
      expect(screen.queryByText("No worksheet required")).toBeNull();
      fireEvent.click(screen.getByRole("tab", { name: /Diagnostics/ }));
      expect(screen.getByText(diagnostic)).toBeInTheDocument();
      unmount();
    }
  });

  it("a snapshot whose source is gone says how to get it back and why Open data is off", () => {
    const stat = statisticalTestAnalysisResult(
      "stat", source, "anderson", { ...DEFAULT_SELECTION, x: 0 }, DEFAULT_PARAMS, ["Signal"],
      { sentence: "s", tables: [{ columns: ["statistic", "value"], rows: [["A²", 0.2]] }] },
    );
    useApp.setState({ datasets: [], analysisResults: [stat], openAnalysisResultId: stat.id });
    render(<AnalysisResultPanel />);
    const open = screen.getByRole("button", { name: "Open data" });
    expect(open).toBeDisabled();
    expect(open.getAttribute("title")).toMatch(/restore.*re-import|undo its delete.*re-import/);
    expect(screen.getByRole("note").textContent).toMatch(/re-import the data/);
  });

  it("reopens a current statistical result with its exact saved question", () => {
    const stat = statisticalTestAnalysisResult(
      "stat", source, "anderson", { ...DEFAULT_SELECTION, x: 0 }, DEFAULT_PARAMS, ["Signal"],
      { sentence: "Current result.", tables: [{ columns: ["statistic", "value"], rows: [["A²", 0.2]] }] },
    );
    useApp.setState({ datasets: [source], analysisResults: [stat], openAnalysisResultId: stat.id });
    render(<AnalysisResultPanel />);
    fireEvent.click(screen.getByRole("button", { name: "Edit / rerun…" }));
    expect(useStatsTestsStore.getState()).toMatchObject({
      open: true, request: { testId: "anderson", selection: { x: 0 }, params: { alpha: 0.05 } },
    });
    expect(useApp.getState()).toMatchObject({ activeId: "source", openAnalysisResultId: null });
  });

  it("inspects and reopens a current Distribution snapshot with its saved controls", () => {
    const distribution = distributionAnalysisResult(
      "distribution", source,
      { col: 0, byCol: null, fitDist: "none", compareOpen: false, percentileInput: 90 },
      { label: "Signal", byLabel: null, hist: { counts: [1], centers: [1.5], edges: [1, 2] },
        desc: { N: 2, mean: 1.5, median: 1.5, std: 0.5, min: 1, q1: 1.25, q3: 1.75, max: 2 },
        norm: null, normNote: "need ≥ 3 values", levels: [], totalLevels: 0, rankedFits: [],
        rankingMetric: "ks_p", quantiles: null, percentileValue: null, skipped: [] },
    );
    useApp.setState({ datasets: [source], analysisResults: [distribution], openAnalysisResultId: distribution.id, distributionOpen: false });
    render(<AnalysisResultPanel />);
    expect(screen.getByText("Current")).toBeInTheDocument();
    expect(screen.getByText("Distribution")).toBeInTheDocument();
    expect(screen.queryByText(/Recalculate updates this output/)).not.toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: "Edit / rerun…" }));
    expect(useDistributionRequestStore.getState().request).toEqual({
      col: 0, byCol: null, fitDist: "none", compareOpen: false, percentileInput: 90, ciPercent: 95, ciBootstrap: false,
    });
    expect(useApp.getState()).toMatchObject({ activeId: "source", distributionOpen: true, openAnalysisResultId: null });
  });

  it("creates a reproducible editable figure from a saved statistical table", async () => {
    const distribution = distributionAnalysisResult(
      "distribution", source,
      { col: 0, byCol: null, fitDist: "none", compareOpen: false, percentileInput: 90 },
      { label: "Signal", byLabel: null, hist: { counts: [2, 1], centers: [1, 2], edges: [0.5, 1.5, 2.5] },
        desc: { N: 3, mean: 1.3, median: 1, std: 0.5, min: 1, q1: 1, q3: 1.5, max: 2 },
        norm: null, normNote: "need more values", levels: [], totalLevels: 0, rankedFits: [],
        rankingMetric: "ks_p", quantiles: null, percentileValue: null, skipped: [] },
    );
    useApp.setState({ datasets: [], analysisResults: [distribution], openAnalysisResultId: distribution.id });
    render(<AnalysisResultPanel />);
    fireEvent.click(screen.getByRole("tab", { name: "Figures" }));
    expect(screen.getByText(/frozen from the saved statistical tables/)).toBeInTheDocument();
    const create = screen.getByRole("button", { name: /Create editable figure: Signal distribution/ });
    fireEvent.click(create);
    fireEvent.click(create);

    await waitFor(() => expect(useApp.getState().editableFigures).toHaveLength(1));
    const document = useApp.getState().editableFigures[0];
    expect(document.data).toMatchObject({ mode: "frozen", snapshot: { time: [1, 2], values: [[2], [1]] } });
    expect(useApp.getState().openAnalysisResultId).toBeNull();
    expect(useApp.getState().plotWindows.some((window) => window.document?.id === document.id)).toBe(true);
  });

  it("does not offer figure creation from a stale statistical snapshot", () => {
    const distribution = distributionAnalysisResult(
      "distribution", source,
      { col: 0, byCol: null, fitDist: "none", compareOpen: false, percentileInput: 90 },
      { label: "Signal", byLabel: null, hist: { counts: [2], centers: [1], edges: [0.5, 1.5] },
        desc: null, norm: null, normNote: null, levels: [], totalLevels: 0, rankedFits: [],
        rankingMetric: "ks_p", quantiles: null, percentileValue: null, skipped: [] },
    );
    useApp.setState({
      datasets: [source], analysisResults: [{ ...distribution, stale: true }],
      openAnalysisResultId: distribution.id,
    });
    render(<AnalysisResultPanel />);
    fireEvent.click(screen.getByRole("tab", { name: "Figures" }));
    const create = screen.getByRole("button", { name: /Create editable figure: Signal distribution/ });
    expect(create).toBeDisabled();
    expect(create).toHaveAttribute("title", expect.stringMatching(/out of date/i));
    expect(screen.getByRole("note")).toHaveTextContent(/run the analysis again/i);
  });

  it("does not offer figure creation while a statistical source is only a lazy preview", () => {
    const distribution = distributionAnalysisResult(
      "distribution", source,
      { col: 0, byCol: null, fitDist: "none", compareOpen: false, percentileInput: 90 },
      { label: "Signal", byLabel: null, hist: { counts: [2], centers: [1], edges: [0.5, 1.5] },
        desc: null, norm: null, normNote: null, levels: [], totalLevels: 0, rankedFits: [],
        rankingMetric: "ks_p", quantiles: null, percentileValue: null, skipped: [] },
    );
    const pending = { ...source, pending: {
      kind: "path", path: "source.opju", bookId: "source", rows: 2, cols: 1,
    } } as typeof source;
    useApp.setState({ datasets: [pending], analysisResults: [distribution], openAnalysisResultId: distribution.id });
    render(<AnalysisResultPanel />);
    fireEvent.click(screen.getByRole("tab", { name: "Figures" }));
    const create = screen.getByRole("button", { name: /Create editable figure: Signal distribution/ });
    expect(create).toBeDisabled();
    expect(create).toHaveAttribute("title", expect.stringMatching(/full source worksheet/i));
    expect(screen.getByRole("note")).toHaveTextContent(/full source worksheet/i);
  });

  it("copies one table or the complete table set from a snapshot result", async () => {
    const distribution = distributionAnalysisResult(
      "distribution", source,
      { col: 0, byCol: null, fitDist: "none", compareOpen: false, percentileInput: 90 },
      { label: "Signal", byLabel: null, hist: { counts: [1], centers: [1.5], edges: [1, 2] },
        desc: { N: 2, mean: 1.5, median: 1.5, std: 0.5, min: 1, q1: 1.25, q3: 1.75, max: 2 },
        norm: null, normNote: "need ≥ 3 values", levels: [], totalLevels: 0, rankedFits: [],
        rankingMetric: "ks_p", quantiles: null, percentileValue: null, skipped: [] },
    );
    copyInline.mockResolvedValue(true);
    useApp.setState({ datasets: [source], analysisResults: [distribution], openAnalysisResultId: distribution.id });
    render(<AnalysisResultPanel />);
    fireEvent.click(screen.getByRole("tab", { name: "Table" }));
    const copyTable = screen.getAllByRole("button", { name: "Copy table" })[0];
    fireEvent.click(copyTable);
    fireEvent.click(copyTable);
    await waitFor(() => expect(copyTable).toBeEnabled());
    expect(copyInline).toHaveBeenCalledWith(distribution.id, 0, distribution.tables);
    expect(copyInline).toHaveBeenCalledTimes(1);
    const exportTable = screen.getAllByRole("button", { name: "Export table…" })[0];
    fireEvent.click(exportTable);
    await waitFor(() => expect(exportTable).toBeEnabled());
    expect(exportInline).toHaveBeenCalledWith(distribution.id, 0, distribution.tables);
    const copyAll = screen.getByRole("button", { name: "Copy all tables" });
    fireEvent.click(copyAll);
    await waitFor(() => expect(copyAll).toBeEnabled());
    expect(copyInline).toHaveBeenCalledWith(distribution.id, undefined, distribution.tables);
  });

  it("does not present a lazy Distribution source as verified current", () => {
    const distribution = distributionAnalysisResult(
      "distribution", source,
      { col: 0, byCol: null, fitDist: "none", compareOpen: false, percentileInput: 90 },
      { label: "Signal", byLabel: null, hist: { counts: [1], centers: [1.5], edges: [1, 2] },
        desc: { N: 2, mean: 1.5, median: 1.5, std: 0.5, min: 1, q1: 1.25, q3: 1.75, max: 2 },
        norm: null, normNote: "need ≥ 3 values", levels: [], totalLevels: 0, rankedFits: [],
        rankingMetric: "ks_p", quantiles: null, percentileValue: null, skipped: [] },
    );
    useApp.setState({
      datasets: [{ ...source, pending: { kind: "path", path: "source.opju", bookId: "source", rows: 2, cols: 1 } }],
      analysisResults: [distribution], openAnalysisResultId: distribution.id,
    });
    render(<AnalysisResultPanel />);
    expect(screen.getByText("Pending", { selector: ".qz-analysis-status" })).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Add summary to report" })).toBeDisabled();
    fireEvent.click(screen.getByRole("tab", { name: /Diagnostics/ }));
    expect(screen.getByText(/Load the full source worksheet to verify this distribution analysis/)).toBeInTheDocument();
  });

  it("inspects and reopens a current Fit Y by X snapshot with its saved controls", () => {
    const fitYByX = fitYByXAnalysisResult(
      "fit-y-by-x", source,
      { xCol: -1, yCol: 0, byCol: null, order: 2, bandInterval: "prediction" },
      { mode: "bivariate", xLabel: "Time", yLabel: "Signal", byLabel: null, levels: [], totalLevels: 0,
        bivariate: { x: [0, 1], y: [1, 2], order: 2,
          regression: { N: 2, coeffs: [1, 1, 0], R2: 1, fPvalue: 0 }, band: null } },
    );
    useApp.setState({ datasets: [source], analysisResults: [fitYByX], openAnalysisResultId: fitYByX.id });
    render(<AnalysisResultPanel />);
    expect(screen.getByText("Current")).toBeInTheDocument();
    expect(screen.getByText("Fit Y by X")).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: "Edit / rerun…" }));
    expect(useFitYByXStore.getState()).toMatchObject({
      open: true,
      request: { xCol: -1, yCol: 0, byCol: null, order: 2, bandInterval: "prediction" },
    });
    expect(useApp.getState()).toMatchObject({ activeId: "source", openAnalysisResultId: null });
  });

  it("reopens a current Variability snapshot with its exact response and factor columns", () => {
    const variabilitySource: Dataset = {
      ...source,
      data: { ...source.data, values: [[1, 10], [2, 20]], labels: ["Signal", "Batch"], units: ["V", ""] },
    };
    const variability = variabilityAnalysisResult(
      "variability", variabilitySource, { responseCol: 0, factorACol: -1, factorBCol: 1 }, {
        responseLabel: "Signal", factorALabel: "Time", factorBLabel: "Batch", levelLabels: [],
        anova: { table: [], a_levels: 2, b_per_a: [], n_per_cell: [], n_total: 2, grand_mean: 1.5,
          alpha: 0.05, a_tested_against: "Error", b_within_a_estimable: false,
          error_estimable: false, balanced: false },
        summary: { cells: [], a_groups: [], grand_mean: 1.5, grand_n: 2, a_levels: 2, balanced: false },
        varComp: null, varCompNote: "not estimable",
      },
    );
    useApp.setState({ datasets: [variabilitySource], analysisResults: [variability], openAnalysisResultId: variability.id });
    render(<AnalysisResultPanel />);
    fireEvent.click(screen.getByRole("button", { name: "Edit / rerun…" }));
    expect(useVariabilityStore.getState()).toMatchObject({
      open: true, request: { responseCol: 0, factorACol: -1, factorBCol: 1 },
    });
    expect(useApp.getState()).toMatchObject({ activeId: "source", openAnalysisResultId: null });
  });

  it("reopens a current Outlier Screening snapshot with its exact method controls", () => {
    const outlier = outlierScreeningAnalysisResult(
      "outlier", source, { col: 0, method: "mad", alpha: 0.01, k: 4, threshold: 4.5 }, {
        channelLabel: "Signal", flaggedRows: [], omittedRows: [], rosnerSteps: [],
        result: { method: "mad", data: {
          modified_z_scores: [0, 0], median: 1.5, mad: 0.5, scale_method: "MAD", threshold: 4.5,
          flagged_indices: [], N: 2, excluded_indices: [], method: "modified z-score",
        } },
      },
    );
    useApp.setState({ datasets: [source], analysisResults: [outlier], openAnalysisResultId: outlier.id });
    render(<AnalysisResultPanel />);
    expect(screen.getByText("Current")).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: "Edit / rerun…" }));
    expect(useOutlierScreeningStore.getState()).toMatchObject({
      open: true, request: { col: 0, method: "mad", alpha: 0.01, k: 4, threshold: 4.5 },
    });
    expect(useApp.getState()).toMatchObject({ activeId: "source", openAnalysisResultId: null });
  });

  it("links a saved outlier row back to the source worksheet selection", () => {
    const outlier = outlierScreeningAnalysisResult(
      "outlier", source, { col: 0, method: "mad", alpha: 0.01, k: 4, threshold: 3.5 }, {
        channelLabel: "Signal", flaggedRows: [{ rowIndex: 1, value: 2, score: 4 }], omittedRows: [], rosnerSteps: [],
        result: { method: "mad", data: {
          modified_z_scores: [0, 4], median: 1.5, mad: 0.5, scale_method: "MAD", threshold: 3.5,
          flagged_indices: [1], N: 2, excluded_indices: [], method: "modified z-score",
        } },
      },
    );
    useApp.setState({ datasets: [source], analysisResults: [outlier], openAnalysisResultId: outlier.id, selection: null });
    render(<AnalysisResultPanel />);
    fireEvent.click(screen.getByRole("tab", { name: "Table" }));
    fireEvent.click(screen.getByRole("button", { name: "Highlight source row" }));
    expect(useApp.getState()).toMatchObject({
      activeId: "source", stageTab: "worksheet", selection: { datasetId: "source", rows: [1] },
    });
  });

  it("refuses row linking from an out-of-date statistical result", () => {
    const outlier = outlierScreeningAnalysisResult(
      "outlier", source, { col: 0, method: "mad", alpha: 0.01, k: 4, threshold: 3.5 }, {
        channelLabel: "Signal", flaggedRows: [{ rowIndex: 1, value: 2, score: 4 }], omittedRows: [], rosnerSteps: [],
        result: { method: "mad", data: {
          modified_z_scores: [0, 4], median: 1.5, mad: 0.5, scale_method: "MAD", threshold: 3.5,
          flagged_indices: [1], N: 2, excluded_indices: [], method: "modified z-score",
        } },
      },
    );
    const changed = { ...source, data: { ...source.data, values: [[1], [99]] } };
    useApp.setState({ datasets: [changed], analysisResults: [outlier], openAnalysisResultId: outlier.id });
    render(<AnalysisResultPanel />);
    fireEvent.click(screen.getByRole("tab", { name: "Table" }));
    expect(screen.getByRole("button", { name: "Highlight source row" })).toBeDisabled();
  });

  it("reopens a current Multivariate snapshot with its exact columns and method controls", () => {
    const multivariate = multivariateAnalysisResult(
      "multivariate", source,
      { columns: [-1, 0], method: "spearman", standardize: true, pcX: 1, pcY: 0 },
      {
        labels: ["Time", "Signal"], sourceRows: [1, 2], inputRows: 2,
        correlation: { r: [[1, 1], [1, 1]], p: [[0, 0], [0, 0]], N: 2, method: "spearman" },
        pca: { coeff: [[0.7, 0.7], [0.7, -0.7]], score: [[-1, 0], [1, 0]],
          latent: [2, 0], explained: [100, 0], cumulative: [100, 100], mu: [0.5, 1.5],
          sigma: [0.5, 0.5], singular: [1, 0] },
      },
    );
    useApp.setState({ datasets: [source], analysisResults: [multivariate], openAnalysisResultId: multivariate.id });
    render(<AnalysisResultPanel />);
    expect(screen.getByText("Current")).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: "Edit / rerun…" }));
    expect(useMultivarStore.getState()).toMatchObject({
      open: true, request: { columns: [-1, 0], method: "spearman", standardize: true, pcX: 1, pcY: 0 },
    });
    expect(useApp.getState()).toMatchObject({ activeId: "source", openAnalysisResultId: null });
  });

  it("presents a saved curve fit with live status, recipe controls, and re-fit setup", async () => {
    const fitted = {
      ...source,
      fitSpec: {
        model: "Linear", xKey: null, yKey: 0, params: [2, 1], errors: [0.1, 0.2],
        R2: 0.99, nPoints: 2, fittedAt: "2026-10-09T00:00:00Z",
      },
    } satisfies Dataset;
    const fitResult = fitAnalysisResult(fitted, fitted.fitSpec);
    useApp.setState({
      datasets: [fitted], analysisResults: [fitResult], openAnalysisResultId: fitResult.id,
      staleFits: ["source"], curveFitOpen: false,
    });
    recalculateFit.mockImplementation(async () => {
      useApp.setState({ staleFits: [] });
      return true;
    });
    render(<AnalysisResultPanel />);
    expect(screen.getByText("Out of date")).toBeInTheDocument();
    expect(screen.getByText("Linear")).toBeInTheDocument();
    expect(screen.getByText("0.99")).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: "Recalculate" }));
    await waitFor(() => expect(screen.getByText("Current")).toBeInTheDocument());
    expect(recalculateFit).toHaveBeenCalledWith(fitResult.id, { updateStatistics: false });
    fireEvent.click(screen.getByRole("button", { name: "Edit / Re-fit…" }));
    expect(useApp.getState()).toMatchObject({
      activeId: "source", stageTab: "plot", xKey: null, yKeys: [0], curveFitOpen: true, openAnalysisResultId: null,
    });
  });

  it("labels a legacy fit's statistics and offers an explicit Update statistics (review item 10)", async () => {
    const legacy = {
      ...source,
      fitSpec: {
        model: "Linear", xKey: null, yKey: 0, params: [2, 1], errors: [0.1, 0.2], RMSE: 1.25,
        uncertainty: "covariance", weight: { mode: "yerr", errKey: 0 }, nPoints: 2,
      },
    } satisfies Dataset;
    const fitResult = fitAnalysisResult(legacy, legacy.fitSpec);
    useApp.setState({ datasets: [legacy], analysisResults: [fitResult], openAnalysisResultId: fitResult.id });
    recalculateFit.mockImplementation(async () => {
      useApp.setState({ status: "updated statistics" });
      return true;
    });
    render(<AnalysisResultPanel />);
    expect(screen.getByText("Legacy (v1, before 2026-11)")).toBeInTheDocument();
    expect(screen.getByText("RMSE (weighted, unitless)")).toBeInTheDocument();
    expect(screen.getByText("Hessian of the weighted SSR")).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: "Update statistics" }));
    await waitFor(() => expect(useApp.getState().status).toBe("updated statistics"));
    expect(recalculateFit).toHaveBeenCalledWith(fitResult.id, { updateStatistics: true });
  });

  it("labels a current fit's statistics and offers no update", () => {
    const current = {
      ...source,
      fitSpec: {
        model: "Linear", xKey: null, yKey: 0, params: [2, 1], errors: [0.1, 0.2], RMSE: 1.25,
        uncertainty: "covariance", statsVersion: 2, weight: { mode: "yerr", errKey: 0 }, nPoints: 2,
      },
    } satisfies Dataset;
    const fitResult = fitAnalysisResult(current, current.fitSpec);
    useApp.setState({ datasets: [current], analysisResults: [fitResult], openAnalysisResultId: fitResult.id });
    render(<AnalysisResultPanel />);
    expect(screen.getByText("Current (v2)")).toBeInTheDocument();
    expect(screen.getByText("RMSE (divided by N, y units)")).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "Update statistics" })).toBeNull();
    // The weighting reads in the Curve Fit panel's words, not the wire enum.
    expect(screen.getByText("Y error column")).toBeInTheDocument();
    expect(screen.queryByText("yerr")).toBeNull();
  });

  it("names unscaled errors and direct weighting in the overview", () => {
    const direct = {
      ...source,
      fitSpec: {
        model: "Linear", xKey: null, yKey: 0, params: [2, 1], statsVersion: 2,
        weight: { mode: "direct", errKey: 0, scaleErrors: false }, nPoints: 2,
      },
    } satisfies Dataset;
    const fitResult = fitAnalysisResult(direct, direct.fitSpec);
    useApp.setState({ datasets: [direct], analysisResults: [fitResult], openAnalysisResultId: fitResult.id });
    render(<AnalysisResultPanel />);
    expect(screen.getByText("Direct (weight column) · errors not scaled by √(reduced χ²)")).toBeInTheDocument();
  });

  it("shows live fit warnings once rather than repeating envelope snapshots", () => {
    const fitted = {
      ...source, fitSpec: { model: "Linear", xKey: null, yKey: 0, exitFlag: 0 },
    } satisfies Dataset;
    const fitResult = fitAnalysisResult(fitted, fitted.fitSpec);
    useApp.setState({ datasets: [fitted], analysisResults: [fitResult], openAnalysisResultId: fitResult.id });
    render(<AnalysisResultPanel />);
    fireEvent.click(screen.getByRole("tab", { name: "Diagnostics (2)" }));
    expect(screen.getAllByText("The optimizer did not report convergence.")).toHaveLength(1);
    expect(screen.getAllByText("This legacy fit does not include fitted parameter values.")).toHaveLength(1);
  });

  it("detects edited fit data as out of date even when automatic recalculation is off", () => {
    const fitted = {
      ...source, fitSpec: { model: "Linear", xKey: null, yKey: 0, params: [2, 1] },
    } satisfies Dataset;
    const fitResult = fitAnalysisResult(fitted, fitted.fitSpec);
    const edited = { ...fitted, data: { ...fitted.data, values: [[1], [99]] } };
    useApp.setState({
      datasets: [edited], analysisResults: [fitResult], openAnalysisResultId: fitResult.id,
      staleFits: [], recalcMode: "off",
    });
    render(<AnalysisResultPanel />);
    expect(screen.getByText("Out of date")).toBeInTheDocument();
    fireEvent.click(screen.getByRole("tab", { name: "Diagnostics (1)" }));
    expect(screen.getByText("The source data changed after this fit. Recalculate or re-fit before using these values.")).toBeInTheDocument();
  });

  it("does not judge a lazy Origin preview stale before its worksheet loads", () => {
    const fitted = {
      ...source, fitSpec: { model: "Linear", xKey: null, yKey: 0, params: [2, 1] },
    } satisfies Dataset;
    const fitResult = fitAnalysisResult(fitted, fitted.fitSpec);
    const pending: Dataset = {
      ...fitted,
      pending: { kind: "path", path: "/source.opju", bookId: "Book1", rows: 2, cols: 1 },
      data: { ...fitted.data, values: [[99], [100]] },
    };
    useApp.setState({ datasets: [pending], analysisResults: [fitResult], openAnalysisResultId: fitResult.id, staleFits: [] });
    render(<AnalysisResultPanel />);
    expect(screen.getByText("Current")).toBeInTheDocument();
  });

  it("keeps source-figure editing available but disables fitted output when the fit is missing", () => {
    const fitted = { ...source, fitSpec: { model: "Linear", xKey: null, yKey: 0, params: [2, 1] } } satisfies Dataset;
    const fitResult = fitAnalysisResult(fitted, fitted.fitSpec);
    useApp.setState({
      datasets: [source], analysisResults: [fitResult], openAnalysisResultId: fitResult.id,
    });
    render(<AnalysisResultPanel />);
    fireEvent.click(screen.getByRole("tab", { name: "Figures" }));
    expect(screen.getByRole("button", { name: "Open fitted plot" })).toBeDisabled();
    expect(screen.getByRole("button", { name: "Build source figure" })).toBeEnabled();
    expect(screen.getByRole("button", { name: "Add fitted plot to report…" })).toBeDisabled();
  });

  it("requires Edit / Re-fit when a legacy recipe has no exact channel bindings", () => {
    const fitted = { ...source, fitSpec: { model: "Linear", params: [2, 1] } } satisfies Dataset;
    const fitResult = fitAnalysisResult(fitted, fitted.fitSpec);
    useApp.setState({ datasets: [fitted], analysisResults: [fitResult], openAnalysisResultId: fitResult.id });
    render(<AnalysisResultPanel />);
    expect(screen.getByRole("button", { name: "Recalculate" })).toBeDisabled();
    expect(screen.getByRole("button", { name: "Edit / Re-fit…" })).toBeEnabled();
    fireEvent.click(screen.getByRole("tab", { name: "Diagnostics (1)" }));
    expect(screen.getByText("The fitted X axis is not recorded unambiguously.")).toBeInTheDocument();
  });

  it("reopens a saved Williamson–Hall result with the exact peak-width recipe", () => {
    const recipe = { rows: [{ twoTheta: 30, fwhm: 0.2 }, { twoTheta: 45, fwhm: 0.3 }],
      wavelengthA: 1.5406, kFactor: 0.9, instrumentalBroadeningDeg: 0.05, sourceKind: "manual" as const };
    const saved = williamsonHallAnalysisResult("wh", source, recipe, {
      grain_size_nm: 24, microstrain: 0.001, r2: 0.98,
      plot_x: [1, 2], plot_y: [0.01, 0.02], fit_line: [0.01, 0.001],
    });
    useApp.setState({ datasets: [source], analysisResults: [saved], openAnalysisResultId: saved.id, reductionsOpen: false });
    render(<AnalysisResultPanel />);
    expect(screen.getByText("Current")).toBeInTheDocument();
    expect(screen.getByText(/Crystallite size 24.00 nm/)).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: "Edit / rerun…" }));
    expect(useWilliamsonHallRequestStore.getState().request).toEqual(recipe);
    expect(useApp.getState()).toMatchObject({ activeId: "source", reductionsOpen: true,
      reductionsMethod: "williamson-hall", openAnalysisResultId: null });
  });
});
