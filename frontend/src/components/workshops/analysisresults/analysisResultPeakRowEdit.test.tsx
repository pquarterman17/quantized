// Pass 24 U2: a saved Peaks result reopened after a row delete read "Record changed" with every field unavailable, even
// when the deleted rows lay outside the rows the peaks were fitted on. A table that read only rows the edit left alone is
// still fresh at their new positions; a delete inside them still reads as changed, with the reason. Through the real store
// actions (deleteRows, insertRows), the Library result panel and the Peaks reopen replay.

import { render, screen } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";

import { fitAnalysisResult } from "../../../lib/fitAnalysisResultLive";
import { peakAnalysisResult } from "../../../lib/peakAnalysisResult";
import { peakRangeReplay } from "../../../lib/peakRangeReplay";
import type { PeakTable } from "../../../lib/peakTable";
import { peakDataFingerprint, peakTableMatchesData } from "../../../lib/peakTableFreshness";
import { referencedRecordState } from "../../../lib/resultInputsRecord";
import type { Dataset } from "../../../lib/types";

vi.mock("../../overlays/ToolWindow", () => ({
  default: ({ title, children }: { title: string; children: React.ReactNode }) => <section aria-label={title}>{children}</section>,
}));

import AnalysisResultPanel from "./AnalysisResultPanel";
import { useApp } from "../../../store/useApp";

const N = 300;
const fitted = Array.from({ length: N - 40 }, (_, i) => 40 + i); // rows 41-300 (1-based)
const xs = Array.from({ length: N }, (_, i) => 20 + i * 0.1);
const bare: Dataset = {
  id: "xrd", name: "film.xrdml",
  data: { time: xs, values: xs.map((x) => [100 * Math.exp(-((x - 40) ** 2) / 2) + 5]), labels: ["Intensity"], units: ["cps"], metadata: {} },
};
const peak = { id: "p1", center: 40, centerErr: null, fwhm: 2.35, fwhmErr: null, height: 100, heightErr: null, area: 250, bg: 5,
  eta: null, model: "Gaussian", status: "fit" as const, excluded: false };
const table: PeakTable = {
  version: 1, peaks: [peak],
  provenance: {
    datasetId: "xrd", datasetName: bare.name, method: "simultaneous", model: "Gaussian", bgDegree: 0, linkMode: "None", constrain: false,
    bgCoeffs: [], R2: 0.99, rmse: 0.1, wavelengthA: 1.5406, xLabel: "2θ", xUnit: "deg", fingerprint: peakDataFingerprint(bare, fitted),
    fittedAt: "2026-11-30T00:00:00Z", rowIds: fitted, fitRange: { rows: [40, N - 1], rowIds: fitted },
  },
};
const withTable: Dataset = { ...bare, peakTable: table };
const live = () => useApp.getState().datasets[0];
const result = () => useApp.getState().analysisResults[0];

beforeEach(() => {
  useApp.setState({
    datasets: [withTable], workbooks: [], activeId: "xrd", selectedIds: ["xrd"], analysisResults: [peakAnalysisResult(withTable, table, 0, null)],
    openAnalysisResultId: null, history: [], future: [], status: "", staleDatasets: [], staleFits: [], namedRanges: [], plotWindows: [], rowRange: undefined,
  });
});

describe("a saved Peaks result after rows are deleted or inserted (U2)", () => {
  it("rows 1-5 deleted, outside the fitted rows 41-300: still current, reopens on its shifted rows", () => {
    useApp.getState().deleteRows("xrd", [0, 1, 2, 3, 4]);
    const d = live();
    expect(d.data.time).toHaveLength(N - 5);
    expect(d.peakTable!.provenance.rowIds).toEqual(fitted.map((r) => r - 5));
    expect(peakTableMatchesData(d.peakTable!, d)).toBe(true);
    expect(referencedRecordState(result(), useApp.getState().datasets)).toBe("current");
    const replay = peakRangeReplay(d, d.peakTable, null);
    expect(replay).toMatchObject({ ok: true, patch: { rowRange: { from: 35, to: N - 6 } } });
    // the same data rows: the first fitted row still has x = 20 + 40 * 0.1
    expect(d.data.time[35]).toBeCloseTo(24, 12);
    useApp.setState({ openAnalysisResultId: result().id });
    render(<AnalysisResultPanel />);
    expect(screen.queryByText("Record changed")).toBeNull();
    expect(screen.getByText("Current")).toBeInTheDocument();
  });

  it("rows inserted above are the same, and undo and redo keep the table fresh", () => {
    useApp.getState().insertRows("xrd", 0, 3);
    expect(peakTableMatchesData(live().peakTable!, live())).toBe(true);
    expect(referencedRecordState(result(), useApp.getState().datasets)).toBe("current");
    useApp.getState().undo();
    expect(peakTableMatchesData(live().peakTable!, live())).toBe(true);
    expect(referencedRecordState(result(), useApp.getState().datasets)).toBe("current");
    useApp.getState().redo();
    expect(peakTableMatchesData(live().peakTable!, live())).toBe(true);
    expect(referencedRecordState(result(), useApp.getState().datasets)).toBe("current");
  });

  it("a delete inside the fitted rows still reads as changed, with the reason", () => {
    useApp.getState().deleteRows("xrd", [100]);
    const d = live();
    expect(peakTableMatchesData(d.peakTable!, d)).toBe(false);
    expect(peakRangeReplay(d, d.peakTable, null)).toEqual({ ok: false, reason: "The saved peak range cannot be replayed: the data it was fitted on has changed." });
    useApp.setState({ openAnalysisResultId: result().id });
    render(<AnalysisResultPanel />);
    expect(screen.queryByText("Current")).toBeNull();
  });

  it("a table that was already stale is not made fresh by a delete elsewhere", () => {
    const edited = { ...withTable, data: { ...withTable.data, values: withTable.data.values.map((v, i) => (i === 150 ? [1] : v)) } };
    useApp.setState({ datasets: [edited] });
    useApp.getState().deleteRows("xrd", [0]);
    expect(peakTableMatchesData(live().peakTable!, live())).toBe(false);
  });

  it("a table with no fitted rows recorded (the whole view) goes stale on any delete, as the data it read changed", () => {
    const whole: PeakTable = { ...table, provenance: { ...table.provenance, rowIds: undefined, fitRange: undefined, fingerprint: peakDataFingerprint(bare) } };
    useApp.setState({ datasets: [{ ...bare, peakTable: whole }] });
    useApp.getState().deleteRows("xrd", [0]);
    expect(peakTableMatchesData(live().peakTable!, live())).toBe(false);
  });
});

describe("a saved Curve Fit result after rows are deleted above its rows (the same record claim)", () => {
  it("stays current: its record was rewritten for the shifted rows and the result claims the rewritten one", () => {
    const ids = Array.from({ length: 30 }, (_, i) => 100 + i);
    const spec = { model: "Linear", xKey: null, yKey: 0, params: [2, 1], rowIds: ids, sourceRowCount: N, nPoints: 30, fittedAt: "2026-11-30T00:00:00Z" };
    const fit: Dataset = { ...bare, fitSpec: spec };
    useApp.setState({ datasets: [fit], analysisResults: [fitAnalysisResult(fit, spec)] });
    expect(referencedRecordState(result(), useApp.getState().datasets)).toBe("current");
    useApp.getState().deleteRows("xrd", [0, 1, 2, 3, 4]);
    expect(live().fitSpec!.rowIds).toEqual(ids.map((r) => r - 5));
    expect(referencedRecordState(result(), useApp.getState().datasets)).toBe("current");
  });
});
