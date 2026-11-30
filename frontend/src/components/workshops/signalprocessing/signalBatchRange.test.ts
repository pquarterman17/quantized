// Every worksheet of a Signal Processing batch goes through the single run's refusal (bug hunt 26, B5).
import { beforeEach, describe, expect, it } from "vitest";

import type { AnalysisSelectionItem } from "../../../lib/analysisSelection";
import { rangedInput, signalRangeOf } from "../../../lib/signalRange";
import type { Dataset } from "../../../lib/types";
import { useAnalysisSelection } from "../../../store/analysisSelection";
import { DEFAULT_SIGNAL_SETTINGS } from "./signalProcessingModel";
import { signalBatchInput, signalBatchNeed } from "./signalBatchRange";

const xs = [1, 2, 3, 4, 5, 6, 7, 8, 9, 10];
const sheet: Dataset = { id: "d", name: "d", data: { time: xs, values: xs.map((x) => [x * x]), labels: ["y"], units: [""], metadata: {} } };
const item = (over: Partial<AnalysisSelectionItem>): AnalysisSelectionItem => ({ datasetId: "d", xKey: null, yKeys: [0], rowIds: null, range: null, rowRange: null, ...over } as AnalysisSelectionItem);
const smooth = { ...DEFAULT_SIGNAL_SETTINGS, operation: "smooth", smoothWindow: 5 } as typeof DEFAULT_SIGNAL_SETTINGS;

beforeEach(() => useAnalysisSelection.setState({ toolId: "signal-processing", selection: null, parked: {}, offeredRanges: {} }));

describe("signalBatchInput", () => {
  it("refuses an X range that leaves fewer points than the operation reads, as the single run does", () => {
    const given = item({ range: { lo: 2, hi: 3, source: "typed" } });
    expect(signalBatchNeed(smooth)).toBe(11);
    expect(() => rangedInput(sheet, signalRangeOf(given), 11)).toThrow(/fewer than/);
    expect(() => signalBatchInput(sheet, given, smooth)).toThrow(/fewer than/);
  });
  it("refuses a range whose From is not below its To", () => {
    expect(() => signalBatchInput(sheet, item({ range: { lo: 3, hi: 3, source: "typed" } }), smooth)).toThrow(/must be below/);
  });
  it("reads exactly the single run's subset when the range fits", () => {
    const given = item({ range: { lo: 1, hi: 10, source: "typed" } });
    expect(signalBatchInput(sheet, given, { ...smooth, smoothWindow: 2 }).time).toEqual(rangedInput(sheet, signalRangeOf(given), 5).input.time);
  });
  it("with no range keeps the batch's own rows", () => {
    expect(signalBatchInput(sheet, item({}), smooth).time).toEqual(xs);
  });
});
