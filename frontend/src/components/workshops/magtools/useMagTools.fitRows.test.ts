// Background reads the rows the user left in (excluded and filtered-out rows out of the FIT), subtracts from every row,
// keeps the excluded flags on the row-aligned output, and records what it did so a reopened result does the same.

import { act, renderHook } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";

import { subtractMagBackground } from "../../../lib/api/magnetometry";
import { magBackgroundSeed } from "../../../lib/backgroundReopenSeed";
import type { DataStruct } from "../../../lib/types";
import { useApp } from "../../../store/useApp";
import { useMagTools } from "./useMagTools";

vi.mock("../../../lib/api/magnetometry", () => ({
  subtractMagBackground: vi.fn(),
  subtractHysteresisBackground: vi.fn(),
  normalizeMagMoment: vi.fn(),
  demagCorrectField: vi.fn(),
}));

const mvt: DataStruct = {
  time: [2, 100, 200, 250, 300], values: [[5], [2], [1.5], [90], [1]], labels: ["Moment"], units: ["emu"],
  metadata: { x_column_name: "Temperature", x_column_unit: "K" },
};

beforeEach(() => {
  vi.clearAllMocks();
  useApp.setState({ datasets: [{ id: "d1", name: "mt.dat", data: mvt, excludedRows: [3] }], activeId: "d1", xKey: null, yKeys: null, seriesOrder: null, status: "" });
  vi.mocked(subtractMagBackground).mockResolvedValue({ corrected: [4, 1, 0.5, 89, 0], slope: -0.01, intercept: 3, warning: "" });
});

describe("useMagTools background with an excluded row", () => {
  it("fits without the excluded row, subtracts from every row, and keeps the row excluded", async () => {
    const { result } = renderHook(() => useMagTools());
    expect(result.current.fitRows).toBe("analysis-view");
    await act(async () => { await result.current.subtractBackground(); });
    const sent = vi.mocked(subtractMagBackground).mock.calls[0][0];
    expect(sent.temperature).toEqual([2, 100, 200, 250, 300]); // every row goes, the flags say which are fitted
    expect(sent.fit_rows).toEqual([true, true, true, false, true]);
    const out = useApp.getState().datasets[1];
    expect(out.data.values).toHaveLength(5); // row-aligned
    expect(out.excludedRows).toEqual([3]);
    expect(useApp.getState().status).toContain("fitted on 4 of 5 rows (1 excluded row left out)");
    expect(useApp.getState().status).toContain("1 excluded row carried to the output");
  });

  it("'Use excluded/filtered rows' fits every row (no fit_rows), as every result made before the option did", async () => {
    const { result } = renderHook(() => useMagTools());
    act(() => result.current.setFitRows("all"));
    await act(async () => { await result.current.subtractBackground(); });
    expect(vi.mocked(subtractMagBackground).mock.calls[0][0].fit_rows).toBeUndefined();
  });

  it("states a backend notice (a fit window with under 2 rows) in the warning", async () => {
    vi.mocked(subtractMagBackground).mockResolvedValue({ corrected: [0, 0, 0, 0, 0], slope: 0, intercept: 0, warning: "The high-T fit window held fewer than 2 rows" });
    const { result } = renderHook(() => useMagTools());
    await act(async () => { await result.current.subtractBackground(); });
    expect(result.current.warning).toContain("fewer than 2 rows");
  });

  it("refuses with the reason when too few rows are left to fit", async () => {
    useApp.setState({ datasets: [{ id: "d1", name: "mt.dat", data: mvt, excludedRows: [0, 1, 2] }] });
    const { result } = renderHook(() => useMagTools());
    await act(async () => { await result.current.subtractBackground(); });
    expect(subtractMagBackground).not.toHaveBeenCalled();
    expect(result.current.error).toContain("Only 2 of 5 rows are left to fit");
  });
});

describe("magBackgroundSeed", () => {
  const base = { path: "mt", fraction: 0.1, xKey: null, yKey: 0 };
  it("reads a record made before the option as 'every row' and a new one as the analysis view", () => {
    expect(magBackgroundSeed(base)?.fitRows).toBe("all");
    expect(magBackgroundSeed({ ...base, inputRows: "analysis-view" })?.fitRows).toBe("analysis-view");
  });
  it("fails closed on an unknown row choice", () => {
    expect(magBackgroundSeed({ ...base, inputRows: "something" })).toBeNull();
  });
});
