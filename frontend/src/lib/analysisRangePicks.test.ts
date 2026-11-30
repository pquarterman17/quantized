// A saved result records the rows it was made over, picked rows included (bug hunt 26, B3): a replay reads exactly
// those rows, and a picks-only run is never recorded as "whole data".
import { describe, expect, it } from "vitest";

import { analysisRangeReplay, recordedRange } from "./analysisRangeReplay";
import { fitRangeRecord } from "./analysisRangeRule";
import { analysisSelectionData, type AnalysisSelectionItem } from "./analysisSelection";
import { analysisSubsetRows } from "./rangeColumnWrite";
import type { Dataset } from "./types";

const xs = [1, 2, 3, 4, 5, 6, 7, 8, 9, 10];
const ds: Dataset = { id: "d", name: "d", data: { time: xs, values: xs.map((x) => [x * x]), labels: ["y"], units: [""], metadata: {} } };
const words = { noun: "baseline range", min: 3 };
const item = (over: Partial<AnalysisSelectionItem>): AnalysisSelectionItem => ({ datasetId: "d", xKey: null, yKeys: [0], rowIds: null, range: null, rowRange: null, ...over } as AnalysisSelectionItem);

describe("fitRangeRecord keeps the picked rows", () => {
  it("a picks-only run records its rows, not the whole data", () => {
    expect(fitRangeRecord(item({ rowIds: [8, 1, 5] }))).toEqual({ rowIds: [1, 5, 8] });
  });
  it("picks inside an X span record both", () => {
    expect(fitRangeRecord(item({ rowIds: [1, 5, 8], range: { lo: 2, hi: 9, source: "dragged" } }))).toEqual({ x: [2, 9], rowIds: [1, 5, 8] });
  });
  it("no range and no picks is still the whole data", () => {
    expect(fitRangeRecord(item({}))).toBeUndefined();
    expect(fitRangeRecord(item({ rowIds: [] }))).toBeUndefined();
  });
});

describe("a replay reads exactly the picked rows", () => {
  const picked = item({ rowIds: [1, 5, 8], range: { lo: 2, hi: 9, source: "dragged" } });
  it("round-trips through the record: the same 3 source rows, not the 8 of the X span", () => {
    const record = recordedRange(fitRangeRecord(picked))!;
    const verdict = analysisRangeReplay(ds, record, null, words);
    expect(verdict.ok).toBe(true);
    if (!verdict.ok) return;
    expect(verdict.patch.rowIds).toEqual([1, 5, 8]);
    const replayed = item({ ...verdict.patch });
    expect(analysisSubsetRows(ds, replayed)).toEqual(analysisSubsetRows(ds, picked));
    expect(analysisSubsetRows(ds, replayed)).toEqual([1, 5, 8]);
    expect(analysisSelectionData(ds, replayed).time).toEqual([2, 6, 9]);
  });
  it("a rows-only pick replays", () => {
    const verdict = analysisRangeReplay(ds, recordedRange({ rowIds: [1, 5, 8] })!, null, words);
    expect(verdict).toMatchObject({ ok: true, patch: { rowIds: [1, 5, 8], range: null, rowRange: null } });
  });
  it("is refused when a picked row is no longer on the worksheet", () => {
    const verdict = analysisRangeReplay(ds, recordedRange({ rowIds: [1, 5, 12] })!, null, words);
    expect(verdict.ok).toBe(false);
    expect(verdict.ok ? "" : verdict.reason).toContain("row 13 is not on the worksheet");
  });
  it("is refused when the picks leave too few points", () => {
    const verdict = analysisRangeReplay(ds, recordedRange({ rowIds: [1, 5] })!, null, words);
    expect(verdict.ok ? "" : verdict.reason).toContain("holds 2 points");
  });
  it("picked rows that cannot be read refuse rather than widen to the whole data", () => {
    const verdict = analysisRangeReplay(ds, recordedRange({ x: [2, 9], rowIds: "oops" })!, null, words);
    expect(verdict.ok).toBe(false);
  });
});
