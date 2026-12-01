// A saved Peaks result records its INPUTS (rows included out of total, the X range). After a row insert or delete that
// moved the rows, the record is restated in the same step so it stays true; a result whose table the edit made stale (or
// that lost a row) keeps what its computation saw. Through the real store actions (deleteRows, insertRows, undo, redo).

import { beforeEach, describe, expect, it, vi } from "vitest";

import { peakAnalysisResult } from "../../../lib/peakAnalysisResult";
import type { PeakTable } from "../../../lib/peakTable";
import { peakDataFingerprint } from "../../../lib/peakTableFreshness";
import { INPUTS_PARAM } from "../../../lib/resultInputsRecord";
import type { Dataset } from "../../../lib/types";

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

interface Item { rows: number; includedRows: number; xRange: [number, number] | null }
const recorded = (): Item => (result().parameters![INPUTS_PARAM] as unknown as { items: Item[] }).items[0];
/** The same numbers computed straight from the sheet: finite x among the table's recorded rows. */
function expected(): Item {
  const d = live();
  const xsIn = d.peakTable!.provenance.rowIds!.map((r) => d.data.time[r]!).filter((x) => Number.isFinite(x));
  return { rows: d.data.time.length, includedRows: xsIn.length, xRange: [Math.min(...xsIn), Math.max(...xsIn)] };
}

describe("a saved Peaks result's recorded inputs across a row edit", () => {
  it("as saved: 300 rows, 260 included", () => {
    expect(recorded()).toMatchObject({ rows: N, includedRows: 260 });
  });

  it("rows 1-5 deleted outside the fitted rows: total 295, included 260, same X range", () => {
    useApp.getState().deleteRows("xrd", [0, 1, 2, 3, 4]);
    expect(recorded().rows).toBe(N - 5);
    const want = expected();
    expect(recorded().includedRows).toBe(want.includedRows);
    expect(recorded().xRange![0]).toBeCloseTo(want.xRange![0], 12);
    expect(recorded().xRange![1]).toBeCloseTo(want.xRange![1], 12);
    expect(want.xRange![0]).toBeCloseTo(24, 12); // the first fitted row, x = 20 + 40 * 0.1
  });

  it("rows inserted above: total grows, included is unchanged; undo and redo restore each sheet's own record", () => {
    useApp.getState().insertRows("xrd", 0, 3);
    expect(recorded()).toMatchObject({ rows: N + 3, includedRows: 260 });
    expect(recorded().includedRows).toBe(expected().includedRows);
    useApp.getState().undo();
    expect(recorded().rows).toBe(N);
    useApp.getState().redo();
    expect(recorded().rows).toBe(N + 3);
  });

  it("a blank row inserted INSIDE the fitted rows is not counted as read", () => {
    useApp.getState().insertRows("xrd", 150, 1);
    expect(recorded().rows).toBe(N + 1);
    expect(recorded().includedRows).toBe(expected().includedRows);
  });

  it("a delete inside the fitted rows keeps the recorded inputs as the computation saw them", () => {
    useApp.getState().deleteRows("xrd", [100]);
    expect(recorded()).toMatchObject({ rows: N, includedRows: 260 });
  });

  it("a table that was already stale keeps its recorded inputs", () => {
    const edited = { ...withTable, data: { ...withTable.data, values: withTable.data.values.map((v, i) => (i === 150 ? [1] : v)) } };
    useApp.setState({ datasets: [edited] });
    useApp.getState().deleteRows("xrd", [0]);
    expect(recorded().rows).toBe(N);
  });

  it("a whole-view table keeps its recorded inputs (it is stale after the edit)", () => {
    const whole: PeakTable = { ...table, provenance: { ...table.provenance, rowIds: undefined, fitRange: undefined, fingerprint: peakDataFingerprint(bare) } };
    const d: Dataset = { ...bare, peakTable: whole };
    useApp.setState({ datasets: [d], analysisResults: [peakAnalysisResult(d, whole, 0, null)] });
    expect(recorded()).toMatchObject({ rows: N, includedRows: N });
    useApp.getState().deleteRows("xrd", [0]);
    expect(recorded().rows).toBe(N);
  });
});
