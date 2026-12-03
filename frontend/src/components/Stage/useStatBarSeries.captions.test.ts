// A bar chart names its series by the plot's own captions (an Origin legend's "C", "M", "L"; `PlotView.seriesLabels`, channel ->
// caption), falling back to the column's name where a channel has none (gubing: B, D, F in the sheet, C, M, L in Origin and its file).
import { renderHook } from "@testing-library/react";
import { describe, expect, it } from "vitest";

import { useStatBarSeries } from "./useStatBarSeries";
import type { StatColumn } from "./useStatStageTypes";

const COLUMNS: StatColumn[] = [{ index: 0, label: "B" }, { index: 1, label: "D" }, { index: 2, label: "F" }];
const series = (captions?: Record<number, string>) =>
  renderHook(() => useStatBarSeries(null, [0, 1, 2], 0, null, null, COLUMNS, "v", undefined, {}, captions)).result.current.barLabels;

describe("useStatBarSeries captions", () => {
  it("names a series by its caption, the column's name where it has none", () => {
    expect(series({ 0: "C", 1: "M" })).toEqual(["C", "M", "F"]);
    expect(series({ 0: "C", 1: "M", 2: "L" })).toEqual(["C", "M", "L"]);
  });
  it("without captions the columns name the series as before", () => {
    expect(series()).toEqual(["B", "D", "F"]);
    expect(series({ 1: "" })).toEqual(["B", "D", "F"]);
  });
});
