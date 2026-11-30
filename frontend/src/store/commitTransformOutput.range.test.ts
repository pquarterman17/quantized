// A signal op or Resample under a subset range records the rows it READ, not the whole analysis view
// (docs/analysis_range_contract.md, "Recording"): the committed result's inputs count the subset's rows and span its X.
// Sheet: 12 rows, X = row, row 4 excluded. Subset rows 2-8 (0-based): rows 2, 3, 5, 6, 7, 8 -> 6 rows, X 2 to 8.
import { beforeEach, describe, expect, it, vi } from "vitest";

import { resampleDataset } from "../lib/api/resample";
import { sigopOf } from "../lib/api/sigopByHandle";
import { INPUTS_PARAM } from "../lib/resultInputsRecord";
import type { Dataset } from "../lib/types";
import { commitTransformOutput } from "./commitTransformOutput";
import { useApp } from "./useApp";

vi.mock("../lib/api/resample", () => ({ resampleDataset: vi.fn() }));
vi.mock("../lib/api/sigopByHandle", () => ({ sigopOf: vi.fn() }));

const SHEET: Dataset = {
  id: "a", name: "a.dat", excludedRows: [4],
  data: { time: Array.from({ length: 12 }, (_v, i) => i), values: Array.from({ length: 12 }, (_v, i) => [i * 2]), labels: ["A"], units: ["V"], metadata: { x_column_name: "t" } },
};
const RANGE = { rows: [2, 8] as [number, number] };
const recorded = () => {
  const inputs = useApp.getState().analysisResults[0]!.parameters?.[INPUTS_PARAM] as { items: { rows: number; includedRows: number; xRange: number[] | null }[] };
  return inputs.items[0]!;
};

beforeEach(() => {
  vi.clearAllMocks();
  vi.mocked(resampleDataset).mockResolvedValue({ dataset: { time: [2, 5, 8], values: [[4], [10], [16]], labels: ["A"], units: ["V"], metadata: {} }, warnings: [], source_range: [2, 8], rows_in: 6, rows_out: 3 });
  vi.mocked(sigopOf).mockResolvedValue({ dataset: { time: [2, 3, 5, 6, 7, 8], values: [[4], [6], [10], [12], [14], [16]], labels: ["A"], units: ["V"], metadata: {} }, warnings: [], flagged: [], rows_in: 6, rows_out: 6 } as never);
  useApp.setState({ datasets: [SHEET], activeId: "a", selectedIds: ["a"], analysisResults: [], history: [], future: [], staleDatasets: [], recalcMode: "manual", macroRecording: false, macroSteps: [] });
});

const resample = { op: "resample" as const, mode: "step" as const, step: 3, method: "linear" as const, outOfRange: "nan" as const, sortUnsorted: false };

describe("a transform under a subset range records the rows it read", () => {
  it("Resample: the recorded inputs count the 6 subset rows and span X 2 to 8, of 12", async () => {
    await commitTransformOutput(useApp.getState, { ...resample, fitRange: RANGE }, "a");
    expect(recorded()).toMatchObject({ rows: 12, includedRows: 6, xRange: [2, 8] });
    // The request carried exactly those rows (independent of the record).
    expect(vi.mocked(resampleDataset).mock.calls[0]![0].dataset.time).toEqual([2, 3, 5, 6, 7, 8]);
  });

  it("a signal op: the same, and without a range it still records the analysis view (11 rows, X 0 to 11)", async () => {
    const sigop = { op: "sigop" as const, method: "median" as const, channels: [0], args: {} };
    await commitTransformOutput(useApp.getState, { ...sigop, fitRange: RANGE }, "a");
    expect(recorded()).toMatchObject({ rows: 12, includedRows: 6, xRange: [2, 8] });
    useApp.setState({ analysisResults: [], datasets: [SHEET] });
    await commitTransformOutput(useApp.getState, sigop, "a");
    expect(recorded()).toMatchObject({ rows: 12, includedRows: 11, xRange: [0, 11] });
  });
});
