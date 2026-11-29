// The subset range of the signal transforms below the windows: what a saved recipe or step replays (lane range-signal).
// The numbers are the scipy / numpy fixture shared with tests/test_range_signal_scipy.py (which pins the backend on
// exactly these rows); the mocked backend here answers with them, so what is asserted is WHERE they land.

import { beforeEach, describe, expect, it, vi } from "vitest";

import fx from "../../../tests/fixtures/wire/range_signal.json";
import { runDerivedWorksheetRecompute } from "../store/derivedWorksheetsRecompute";
import type { AppState } from "../store/useApp";
import { sanitizeSignalAnalysisRecipe } from "./signalRecipe";
import { blankOutside, rangedInput, signalRangeParse, signalRangeRefusal } from "./signalRange";
import { computeTransform, transformParamsOf } from "./transformRun";
import { computeResampleRanged } from "./transformResample";
import { computeSpectrogramRanged } from "./transformSpectrogram";
import type { DataStruct, Dataset } from "./types";

const { correctionMock, sigopMock, resampleMock, spectrogramMock } = vi.hoisted(() => ({
  correctionMock: vi.fn(), sigopMock: vi.fn(), resampleMock: vi.fn(), spectrogramMock: vi.fn(),
}));
vi.mock("./api", async (importOriginal) => ({ ...(await importOriginal<typeof import("./api")>()), applyCorrections: correctionMock }));
vi.mock("./api/sigopByHandle", () => ({ sigopOf: sigopMock }));
vi.mock("./api/resample", () => ({ resampleDataset: resampleMock }));
vi.mock("./api/spectrogram", () => ({ runSpectrogram: spectrogramMock }));

const X: number[] = fx.x;
const Y: number[] = fx.y;
const N = X.length;
const DATA: DataStruct = { time: X, values: Y.map((y) => [y]), labels: ["V"], units: ["mV"], metadata: { xUnit: "s" } };
const SHEET: Dataset = { id: "d1", name: "scope", data: DATA, excludedRows: fx.excludedRows };
const SUBSET: number[] = fx.subsetRows; // rows 11..30 with row 18 excluded
const RANGE = { rows: [fx.rowFrom, fx.rowTo] as [number, number] };

const recipe = (extra: Record<string, unknown> = {}) => sanitizeSignalAnalysisRecipe({
  kind: "signal-correction", version: 1, operation: "Smooth", xUnit: "s", channels: [{ index: 0, label: "V", unit: "mV" }],
  params: { signalChannels: [0], smoothEnabled: true, smoothMethod: "savitzky-golay", smoothWindow: fx.smoothWindow, smoothPolyOrder: fx.smoothOrder },
  ...extra,
})!;

/** What the backend returns for the subset it is sent: scipy's savgol, from the shared fixture. */
function backendSavgol({ dataset }: { dataset: DataStruct }): Promise<DataStruct> {
  expect(dataset.time).toEqual(SUBSET.map((r) => X[r])); // exactly the subset's rows
  return Promise.resolve({ ...dataset, values: (fx.smoothed as number[]).map((v) => [v]) });
}

beforeEach(() => {
  vi.clearAllMocks();
  correctionMock.mockImplementation(backendSavgol);
});

describe("a smoothing recipe with a recorded range", () => {
  it("writes scipy's values on the subset's rows and leaves every other row blank", async () => {
    const r = recipe({ fitRange: { rows: RANGE.rows } });
    expect(r.kind === "signal-correction" && r.inputRows).toBe("analysis-view"); // a range always reads the analysis view
    const out = await computeTransform(transformParamsOf({ op: "signal", recipe: r }), SHEET, []);
    const view = N - fx.excludedRows.length; // the output sheet has the analysis view's rows
    expect(out.data.time).toHaveLength(view);
    const filled = out.data.values.flatMap((row, i) => (Number.isFinite(row[0]) ? [i] : []));
    expect(filled).toHaveLength(SUBSET.length);
    expect(filled.map((i) => out.data.time[i])).toEqual(SUBSET.map((row) => X[row]));
    expect(filled.map((i) => out.data.values[i][0])).toEqual(fx.smoothed); // = scipy.signal.savgol_filter on the subset
    expect(out.data.values.filter((row) => Number.isNaN(row[0]))).toHaveLength(view - SUBSET.length);
    expect(out.datasetPatch?.raw?.time).toHaveLength(view); // `raw` is row-aligned with the output
  });

  it("a linked worksheet recalculates with the same range, blank outside it", async () => {
    const r = recipe({ fitRange: { rows: RANGE.rows } });
    const sheet: Dataset = { id: "d2", name: "scope (Smooth)", data: DATA, derivedFrom: { datasetId: "d1", pipeline: "Smooth" }, analysisRecipe: r };
    const get = () => ({ datasets: [SHEET, sheet] }) as unknown as AppState;
    const { sheet: made } = await runDerivedWorksheetRecompute(get, sheet);
    const kept = made.data.values.filter((row) => Number.isFinite(row[0])).map((row) => row[0]);
    expect(kept).toEqual(fx.smoothed);
  });

  it("is refused, with the reason, when the recorded rows are not on the worksheet any more", async () => {
    const r = recipe({ fitRange: { rows: [30, 90] } });
    await expect(computeTransform(transformParamsOf({ op: "signal", recipe: r }), SHEET, [])).rejects.toThrow(/beyond the worksheet.s 40 rows/);
    expect(correctionMock).not.toHaveBeenCalled(); // never widened to the whole data
  });

  it("is refused when the range leaves fewer points than the smoothing window", async () => {
    const r = recipe({ fitRange: { x: [5, 6] } });
    await expect(computeTransform(transformParamsOf({ op: "signal", recipe: r }), SHEET, [])).rejects.toThrow(/holds 3 points, fewer than the 5 the analysis needs/);
  });

  it("a malformed recorded range rejects the recipe instead of running on the whole data", () => {
    expect(recipe({ fitRange: { x: [9, 3] } })).toBeUndefined();
    expect(recipe({ fitRange: { rows: [4, 2] } })).toBeUndefined();
    expect(recipe({ fitRange: { nope: 1 } })).toBeUndefined();
  });

  it("two ranges on one transform (the legacy output trim and a subset range) are refused", () => {
    const both = sanitizeSignalAnalysisRecipe({
      kind: "signal-correction", version: 1, operation: "Smooth", xUnit: "s", channels: [{ index: 0, label: "V", unit: "mV" }],
      params: { signalChannels: [0], smoothEnabled: true, smoothMethod: "moving", smoothWindow: 2, xTrimMin: 1, xTrimMax: 4 },
      fitRange: { x: [5, 9] },
    });
    expect(both).toBeUndefined();
  });
});

describe("blankOutside", () => {
  it("refuses a transform that did not return one row per subset row", () => {
    const ranged = rangedInput(SHEET, RANGE, 2);
    expect(() => blankOutside(ranged, { ...ranged.input, time: ranged.input.time.slice(1), values: ranged.input.values.slice(1) })).toThrow(/returned 18 rows for the 19 rows/);
  });

  it("the shared predicate: shape, rows on the sheet, points", () => {
    expect(signalRangeRefusal({ x: [3, 3] }, N, 10, 2, "signal range")).toMatch(/From \(3\) must be below its To \(3\)/);
    expect(signalRangeRefusal({ rows: [0, N + 5] }, N, 10, 2, "signal range")).toMatch(/beyond the worksheet's 40 rows/);
    expect(signalRangeRefusal(undefined, N, 0, 99, "signal range")).toBeNull();
    expect(() => signalRangeParse({ rowIds: [] })).toThrow(/picked rows/);
  });
});

describe("Reduce XY and the filters (sigop) over a range", () => {
  const params = (method: string, extra: Record<string, unknown> = {}) =>
    transformParamsOf({ op: "sigop", method, channels: [0], args: { window: 5 }, fitRange: RANGE, ...extra });
  const echo = (scale = 1) => ({ dataset }: { dataset: DataStruct }) => ({ dataset: { time: [...dataset.time], values: dataset.values.map((r: number[]) => [r[0] * scale]), labels: ["V"], units: ["mV"], metadata: {} } });

  it("a row-keeping filter is computed on the subset and written blank outside it", async () => {
    sigopMock.mockImplementation(async (_held: DataStruct, plain: DataStruct) => ({ ...echo(2)({ dataset: plain }), warnings: [], flagged: {}, rows_in: plain.time.length, rows_out: plain.time.length }));
    const out = await computeTransform(params("median"), SHEET, []);
    const sentRows = (sigopMock.mock.calls[0]![1] as DataStruct).time;
    expect(sentRows).toEqual(SUBSET.map((r) => X[r]));
    expect(out.data.time).toHaveLength(N - fx.excludedRows.length);
    const kept = out.data.values.map((row) => row[0]).filter(Number.isFinite);
    expect(kept).toEqual(SUBSET.map((r) => Y[r] * 2));
  });

  const fewer = async (_held: DataStruct, plain: DataStruct) => ({ dataset: { time: [0, 1, 2], values: [[1], [2], [3]], labels: ["V"], units: ["mV"], metadata: {} }, warnings: [], flagged: {}, rows_in: plain.time.length, rows_out: 3 });

  it("a method that makes fewer rows takes the subset as its whole input, with no blank placement", async () => {
    sigopMock.mockImplementation(fewer);
    const out = await computeTransform(params("reduce-nth", { args: { n: 2 } }), SHEET, []);
    expect((sigopMock.mock.calls[0]![1] as DataStruct).time).toEqual(SUBSET.map((r) => X[r]));
    expect(out.data.time).toEqual([0, 1, 2]);
  });

  it("a row-keeping filter that comes back on a different X is refused, not written onto the wrong rows", async () => {
    sigopMock.mockImplementation(fewer);
    await expect(computeTransform(params("hilbert"), SHEET, [])).rejects.toThrow(/did not return the rows of the range/);
  });
});

describe("Resample over a range bounds the input and the output grid", () => {
  const resampleParams = (extra: Record<string, unknown>) => transformParamsOf({ op: "resample", method: "linear", outOfRange: "nan", sortUnsorted: false, fitRange: { x: [5, 14.5] }, ...extra });
  const okResult = { dataset: { time: [5, 14.5], values: [[1], [2]], labels: ["V"], units: ["mV"], metadata: {} }, warnings: [], rows_in: 19, rows_out: 2, source_range: [5, 14.5] };

  beforeEach(() => resampleMock.mockResolvedValue(okResult));

  it("interpolates only the subset's rows", async () => {
    const p = resampleParams({ mode: "n_points", nPoints: 9 });
    if (p.op !== "resample") throw new Error("op");
    await computeResampleRanged(p, SHEET, null);
    const body = resampleMock.mock.calls[0]![0] as { dataset: DataStruct };
    expect(body.dataset.time).toEqual(X.filter((x, i) => x >= 5 && x <= 14.5 && !fx.excludedRows.includes(i)));
  });

  it("refuses an explicit grid that reaches outside the range, never extrapolating", async () => {
    const p = resampleParams({ mode: "range", start: 4, stop: 12, step: 1 });
    if (p.op !== "resample") throw new Error("op");
    await expect(computeResampleRanged(p, SHEET, null)).rejects.toThrow(/reaches outside the range \(X 5 to 14.5\)/);
    expect(resampleMock).not.toHaveBeenCalled();
  });

  it("a matched grid keeps only the matched X values inside the range", async () => {
    const p = resampleParams({ mode: "match", with: { id: "m", name: "grid" } });
    if (p.op !== "resample") throw new Error("op");
    const match: DataStruct = { time: [1, 6, 8, 12, 20, 30], values: [[0], [0], [0], [0], [0], [0]], labels: ["g"], units: [""], metadata: {} };
    await computeResampleRanged(p, SHEET, { name: "grid", data: match });
    expect((resampleMock.mock.calls[0]![0] as { match_x: number[] }).match_x).toEqual([6, 8, 12]);
  });

  it("a rows range bounds the grid by the rows' own X extent", async () => {
    const p = resampleParams({ mode: "range", start: 6, stop: 20, step: 1, fitRange: { rows: [10, 20] } });
    if (p.op !== "resample") throw new Error("op");
    await expect(computeResampleRanged(p, SHEET, null)).rejects.toThrow(/reaches outside the range/);
  });
});

describe("the spectrogram of a subset", () => {
  it("is computed on exactly the subset's rows", async () => {
    spectrogramMock.mockResolvedValue({ time: [0], values: [[1]], labels: ["f"], units: [""], metadata: {} });
    const p = transformParamsOf({ op: "spectrogram", channel: 0, segment_len: 8, window: "hann", overlap: 0.5, scaling: "psd", detrend: "mean", resample: false, fitRange: RANGE });
    if (p.op !== "spectrogram") throw new Error("op");
    await computeSpectrogramRanged(p, SHEET);
    const body = spectrogramMock.mock.calls[0]![0] as { dataset: DataStruct; fitRange?: unknown };
    expect(body.dataset.time).toEqual(SUBSET.map((r) => X[r]));
    expect(body.fitRange).toBeUndefined(); // the range is the recipe's; the request carries the rows
  });
});
