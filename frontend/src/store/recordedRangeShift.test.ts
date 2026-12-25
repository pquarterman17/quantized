// A saved result keeps its rows when rows above them are deleted (pass 23 U3 and U4), through the real store actions.
// The numbers are checked against an independent computation (numpy polyfit values for y = 3 + 0.5 x on the same rows).
import { beforeEach, describe, expect, it } from "vitest";

import { analysisRangeReplay, recordedRange } from "../lib/analysisRangeReplay";
import type { AnalysisResult } from "../lib/analysisResult";
import { fitDataForSpec } from "../lib/fitselection";
import { fitReplayRefusal } from "../lib/fitReplayRefusal";
import { fitRowXFingerprint } from "../lib/fitRowFingerprint";
import { peakRangeReplay } from "../lib/peakRangeReplay";
import { shiftRecordedRows } from "../lib/recordedRangeShift";
import type { PeakTable } from "../lib/peakTable";
import type { Dataset } from "../lib/types";
import { useApp } from "./useApp";

const N = 60;
const xs = Array.from({ length: N }, (_, i) => i);
const rowsOf = (from: number, to: number) => Array.from({ length: to - from + 1 }, (_, i) => from + i);
const fitted = rowsOf(10, 39);

function sheet(): Dataset {
  return {
    id: "d", name: "s.csv",
    data: { time: xs, values: xs.map((x) => [3 + 0.5 * x]), labels: ["y"], units: [""], metadata: {} },
    fitSpec: {
      model: "linear", xKey: null, yKey: 0, params: [3, 0.5], rowIds: fitted, sourceRowCount: N, nPoints: 30,
      rowXFingerprint: fitRowXFingerprint(fitted.map((r) => xs[r])), fitRange: { rows: [10, 39], rowIds: fitted },
    },
  } as Dataset;
}
const result = (producer: string, fitRange: unknown): AnalysisResult => ({
  version: 1, id: producer, name: producer, producer, sources: [{ datasetId: "d", role: "input" }], outputs: [],
  parameters: { settings: { method: "als", fitRange: fitRange as never } }, warnings: [], createdAt: "2026-11-30",
} as unknown as AnalysisResult);
const fitRangeOf = (id: string) => (useApp.getState().analysisResults.find((r) => r.id === id)!.parameters!["settings"] as { fitRange: unknown }).fitRange;
const baseline = { rows: [10, 39] };
const words = { noun: "baseline range", min: 3 };

beforeEach(() => {
  useApp.setState({
    datasets: [sheet()], workbooks: [], activeId: "d", selectedIds: ["d"], xKey: null, yKeys: [0], namedRanges: [], plotWindows: [],
    analysisResults: [result("baseline-subtract", baseline), result("curve-measure", { rows: [10, 39], rowIds: [12, 20, 30] })],
    history: [], future: [], status: "", staleDatasets: [], rowRange: undefined,
  });
});

describe("a saved fit follows rows deleted or inserted above it (U3)", () => {
  it("deleting 5 rows above shifts the fitted rows, and the replay still reads the same data rows", () => {
    useApp.getState().deleteRows("d", [0, 1, 2, 3, 4]);
    const d = useApp.getState().datasets[0];
    expect(d.fitSpec).toMatchObject({ rowIds: rowsOf(5, 34), sourceRowCount: 55, fitRange: { rows: [5, 34], rowIds: rowsOf(5, 34) } });
    expect(fitReplayRefusal(d, d.fitSpec!)).toBeNull();
    const sel = fitDataForSpec(d, d.fitSpec!, null, [0], null)!;
    expect(sel).not.toBeNull();
    expect(sel.x).toEqual(fitted.map((r) => xs[r])); // x 10..39, the rows it was fitted on
    // numpy.polyfit(x, y, 1) on those rows: slope 0.5, intercept 3
    const n = sel.x.length;
    const mx = sel.x.reduce((a, b) => a + b) / n;
    const my = sel.y.reduce((a, b) => a + b) / n;
    const slope = sel.x.reduce((a, x, i) => a + (x - mx) * (sel.y[i] - my), 0) / sel.x.reduce((a, x) => a + (x - mx) ** 2, 0);
    expect(slope).toBeCloseTo(0.5, 12);
    expect(my - slope * mx).toBeCloseTo(3, 12);
  });
  it("inserting rows above shifts it the other way", () => {
    useApp.getState().insertRows("d", 0, 3);
    const d = useApp.getState().datasets[0];
    expect(d.fitSpec).toMatchObject({ rowIds: rowsOf(13, 42), sourceRowCount: 63 });
    expect(fitReplayRefusal(d, d.fitSpec!)).toBeNull();
    expect(fitDataForSpec(d, d.fitSpec!, null, [0], null)!.x).toEqual(fitted.map((r) => xs[r]));
  });
  it("a deleted fitted row is left as it was, and the replay says why instead of refitting on other rows", () => {
    useApp.getState().deleteRows("d", [20]);
    const d = useApp.getState().datasets[0];
    expect(d.fitSpec).toMatchObject({ rowIds: fitted, sourceRowCount: N });
    expect(fitReplayRefusal(d, d.fitSpec!)).toMatch(/no longer match the worksheet \(59 rows now, 60 when fitted\)\. Rows it fitted were deleted/);
    expect(fitDataForSpec(d, d.fitSpec!, null, [0], null)).toBeNull();
  });
  it("one undo restores the sheet and the record together", () => {
    useApp.getState().deleteRows("d", [0, 1, 2, 3, 4]);
    useApp.getState().undo();
    const d = useApp.getState().datasets[0];
    expect(d.data.time.length).toBe(N);
    expect(d.fitSpec).toMatchObject({ rowIds: fitted, sourceRowCount: N });
    expect(fitRangeOf("baseline-subtract")).toEqual(baseline);
  });
});

describe("a saved result's recorded rows follow the sheet (U4)", () => {
  it("Baseline and Crossings and rise time: the window and the picks move up by the deleted rows above", () => {
    useApp.getState().deleteRows("d", [0, 1, 2, 3, 4]);
    expect(fitRangeOf("baseline-subtract")).toEqual({ rows: [5, 34] });
    expect(fitRangeOf("curve-measure")).toEqual({ rows: [5, 34], rowIds: [7, 15, 25] });
    const ds = useApp.getState().datasets[0];
    const verdict = analysisRangeReplay(ds, recordedRange(fitRangeOf("baseline-subtract"))!, null, words);
    expect(verdict).toMatchObject({ ok: true, patch: { rowRange: { from: 5, to: 34 } } });
    // the same data rows as before the delete: x 10 .. 39
    expect([ds.data.time[5], ds.data.time[34]]).toEqual([10, 39]);
  });
  it("rows deleted inside shrink the window as a live range does; an insert inside grows it", () => {
    expect(shiftRecordedRows({ rows: [10, 39] as [number, number] }, { kind: "delete", deleted: new Set([10, 11]) })).toEqual({ rows: [10, 37] });
    expect(shiftRecordedRows({ rows: [10, 39] as [number, number] }, { kind: "insert", at: 20, count: 2 })).toEqual({ rows: [10, 41] });
    expect(shiftRecordedRows({ x: [1, 2] as [number, number] }, { kind: "delete", deleted: new Set([0]) })).toEqual({ x: [1, 2] });
  });
  it("when every recorded row is deleted the reopen is refused with rows moved, never replayed on other data", () => {
    useApp.getState().deleteRows("d", rowsOf(10, 39));
    const record = fitRangeOf("baseline-subtract");
    const ds = useApp.getState().datasets[0];
    const verdict = analysisRangeReplay(ds, recordedRange(record)!, null, words);
    expect(verdict.ok).toBe(false);
    expect(verdict.ok ? "" : verdict.reason).toContain("its rows moved since this result was saved");
    expect(fitReplayRefusal(ds, ds.fitSpec!)).toMatch(/cannot be replayed/);
    expect(recordedRange(fitRangeOf("curve-measure"))).toMatchObject({ moved: true });
  });
  it("a result of another worksheet is left alone", () => {
    useApp.setState({ analysisResults: [{ ...result("baseline-subtract", baseline), sources: [{ datasetId: "other", role: "input" }] } as AnalysisResult] });
    useApp.getState().deleteRows("d", [0]);
    expect(fitRangeOf("baseline-subtract")).toEqual(baseline);
  });
});

describe("a saved peak table follows the rows and reopens on its picks", () => {
  it("shifts its window and picks; the replay carries the picks", () => {
    const table = { peaks: [], provenance: { datasetId: "d", datasetName: "s.csv", fingerprint: null, rowIds: [12, 14, 20, 22, 30, 32], fitRange: { rows: [10, 39], rowIds: [12, 14, 20, 22, 30, 32] }, fittedAt: "x" } } as unknown as PeakTable;
    useApp.setState({ datasets: [{ ...sheet(), peakTable: table }] });
    useApp.getState().deleteRows("d", [0, 1, 2, 3, 4]);
    const ds = useApp.getState().datasets[0];
    expect(ds.peakTable!.provenance).toMatchObject({ rowIds: [7, 9, 15, 17, 25, 27], fitRange: { rows: [5, 34], rowIds: [7, 9, 15, 17, 25, 27] } });
    expect(peakRangeReplay(ds, ds.peakTable, null)).toMatchObject({ ok: true, patch: { rowRange: { from: 5, to: 34 }, rowIds: [7, 9, 15, 17, 25, 27] } });
    useApp.getState().deleteRows("d", rowsOf(5, 34));
    const gone = useApp.getState().datasets[0];
    const verdict = peakRangeReplay(gone, gone.peakTable, null);
    expect(verdict.ok ? "" : verdict.reason).toContain("rows moved since this result was saved");
  });
});
