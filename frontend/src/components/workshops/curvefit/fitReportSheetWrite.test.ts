// "Update report" without the Curve Fit panel (worksheet export, audit 1.2): the existing recalculation route re-runs
// the saved fit, then the SAME report sheet is rewritten with the report built from that fit. Real store and commit;
// only the network (fit, report, model list) is doubled.

import { beforeEach, describe, expect, it, vi } from "vitest";

import { fitAnalysisResult } from "../../../lib/fitAnalysisResult";
import type { FitReportResult } from "../../../lib/api/fitReport";
import { reportSheetStatus } from "../../../lib/fitReportSheet";
import type { Dataset, FitSpec } from "../../../lib/types";
import { useApp } from "../../../store/useApp";

const mocks = vi.hoisted(() => ({ fitModel: vi.fn(), fitReport: vi.fn(), listFitModels: vi.fn() }));
vi.mock("../../../lib/api", async (importOriginal) => ({ ...(await importOriginal<typeof import("../../../lib/api")>()), fitModel: mocks.fitModel }));
vi.mock("../../../lib/api/fitReport", () => ({ fitReport: mocks.fitReport }));
vi.mock("../../../lib/api/curvefit", async (importOriginal) => ({ ...(await importOriginal<typeof import("../../../lib/api/curvefit")>()), listFitModels: mocks.listFitModels }));

import { reportUpdateTarget } from "../../../lib/fitReportUpdateGate";
import { commitFitReportSheet, updateFitReportSheet as update } from "./fitReportSheetWrite";

const spec: FitSpec = { model: "Linear", xKey: null, yKey: 0, params: [2, 1], errors: [0.1, 0.2], p0: [1, 0], fixed: [false, false], nPoints: 3, fittedAt: "2026-10-09T00:00:00Z" };
const source: Dataset = { id: "source", name: "Line", data: { time: [0, 1, 2], values: [[1], [3], [5]], labels: ["Y"], units: ["V"], metadata: {} }, fitSpec: spec };
const repOf = (value: number): FitReportResult => ({
  level: 0.95, parameters: [{ value, error: 0.1, t: 20, prob: 1e-9, lcl: 1, ucl: 3 }, { value: 1, error: 0.2, t: 5, prob: 1e-3, lcl: 0, ucl: 2 }], anova: [],
  covariance: null, correlation: null, stats: { n: 3, dof: 1, rss: 0, reducedChiSq: 0, R2: 1, adjR2: 1, rootMSE: 0 },
});
const reportSheet = () => useApp.getState().datasets.find((d) => d.name.endsWith("fit report"))!;
const valueColumn = () => reportSheet().data.values.map((r) => r[3]);

beforeEach(() => {
  vi.clearAllMocks();
  mocks.fitModel.mockResolvedValue({ params: [3, 1], errors: [0.1, 0.2], R2: 1, RMSE: 0, yFit: [1, 3, 5], exitFlag: 1 });
  mocks.fitReport.mockResolvedValue(repOf(3));
  mocks.listFitModels.mockResolvedValue({ models: [{ name: "Linear", paramNames: ["slope", "intercept"] }] });
  useApp.setState(useApp.getInitialState(), true);
  useApp.setState({ datasets: [source], activeId: "source", analysisResults: [fitAnalysisResult(source, spec)], staleFits: [], history: [], future: [], xKey: null, yKeys: [0], fitOverlay: null });
  commitFitReportSheet({ dataset: source, model: "Linear", paramNames: ["slope", "intercept"], params: [2, 1], yKey: 0, xKey: null, rep: repOf(2), weighted: false, existing: null, blocked: null });
});

/** The export's call: the gate says what to update, or why not (the same refusal the dialog shows); then the update runs. */
const run = async (id: string) => {
  const s = useApp.getState();
  const target = reportUpdateTarget(s.analysisResults, s.datasets, id);
  return "blocked" in target ? { ok: false as const, reason: target.blocked } : update(useApp.getState, target);
};
const isStale = () => { const s = useApp.getState(); return reportSheetStatus(reportSheet(), s.analysisResults, s.datasets, s.staleDatasets)?.kind === "stale"; };

describe("updateFitReportSheet", () => {
  it("recalculates the fit, rewrites the SAME report sheet with the new numbers, and the report reads current", async () => {
    const id = reportSheet().id;
    expect(valueColumn()).toContain(2);
    useApp.setState({ staleDatasets: [id] });
    expect(isStale()).toBe(true);
    expect(await run(id)).toEqual({ ok: true });
    expect(mocks.fitModel).toHaveBeenCalledTimes(1);
    expect(mocks.fitReport).toHaveBeenCalledWith(expect.objectContaining({ params: [3, 1], y: [1, 3, 5], level: 0.95 }));
    expect(useApp.getState().datasets.filter((d) => d.name.endsWith("fit report"))).toHaveLength(1); // replaced in place
    expect(reportSheet().id).toBe(id);
    expect(valueColumn()).toContain(3);
    expect(valueColumn()).not.toContain(2);
    expect(isStale()).toBe(false);
  });

  it("changes nothing when the fit cannot be recalculated, and says why", async () => {
    const id = reportSheet().id;
    const before = reportSheet().data;
    mocks.fitModel.mockRejectedValue(new Error("the fitter is offline"));
    const done = await run(id);
    expect(done.ok).toBe(false);
    expect(reportSheet().data).toBe(before);
    expect(mocks.fitReport).not.toHaveBeenCalled();
  });

  it("refuses when the source worksheet is gone, with the reason, before any request", async () => {
    useApp.setState({ datasets: useApp.getState().datasets.filter((d) => d.id !== "source") });
    expect(await run(reportSheet().id)).toEqual({ ok: false, reason: "the worksheet this fit was made on is gone" });
    expect(mocks.fitModel).not.toHaveBeenCalled();
  });

  it("refuses to replace a report sheet that was edited (it would add a new sheet instead)", async () => {
    useApp.setState((s) => ({ datasets: s.datasets.map((d) => (d.name.endsWith("fit report") ? { ...d, hiddenCols: [1] } : d)) }));
    const done = await run(reportSheet().id);
    expect(done.ok).toBe(false);
    expect(mocks.fitModel).not.toHaveBeenCalled();
  });
});
