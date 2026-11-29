// Optical gap By levels over a subset range (range-domain): the range applies within each level, so a
// level's gap is computed on that level's rows inside the range; a level the range leaves too few
// points is refused, named. tests/test_range_domain_numpy.py pins the per-level gap against numpy polyfit.

import { fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";

import { taucFit } from "../../../lib/api/analysisExtras";
import type { DataStruct } from "../../../lib/types";
import { useAnalysisSelection } from "../../../store/analysisSelection";
import { useApp } from "../../../store/useApp";
import OpticalGapByLevel from "./OpticalGapByLevel";

vi.mock("../../../lib/api", () => ({ fetchBookData: vi.fn() }));
vi.mock("../../../lib/api/analysisExtras", () => ({ taucFit: vi.fn() }));

// Column 0 = Group (levels 0 and 1, six rows each), 1 = Y; X is the time axis 0..11.
const DATA: DataStruct = {
  time: Array.from({ length: 12 }, (_, i) => i),
  values: Array.from({ length: 12 }, (_, i) => [i < 6 ? 0 : 1, i * 2]),
  labels: ["Group", "Y"], units: ["", ""], metadata: {},
};
const settings = { xUnit: "eV", signal: "alpha", percent: false, thickness: "", kind: "direct", eMin: "1", eMax: "2" } as const;
const item = (range: { lo: number; hi: number }) => ({
  datasetId: "d1", xKey: null, yKeys: [1], errorBindings: [], errorKeys: {}, factorKeys: [], rowIds: null, roi: null,
  range: { ...range, source: "typed" as const },
});
const rangeOn = (range: { lo: number; hi: number }) =>
  useAnalysisSelection.setState({ toolId: "optical-gap", parked: {}, selection: { version: 1, source: "tool-default", createdAt: "", items: [item(range)] } });
const bodyRows = () => within(screen.getByRole("table")).getAllByRole("row").slice(1);
const pickGroup = () => fireEvent.change(screen.getByLabelText(/By \(optional\)/), { target: { value: "0" } });

beforeEach(() => {
  vi.clearAllMocks();
  useAnalysisSelection.setState({ toolId: null, selection: null, parked: {}, offeredRanges: {} });
  useApp.setState({ datasets: [{ id: "d1", name: "run.dat", data: DATA }], activeId: "d1", xKey: null, yKeys: [1], seriesOrder: null });
  vi.mocked(taucFit).mockImplementation((async (req: { y: number[] }) => ({ eg: req.y[0], eg_se: 0.5, e_min: 1, e_max: 2, r2: 0.99, n_fit: 4 })) as never);
});

describe("Optical gap By levels over a range", () => {
  it("fits each level on that level's rows inside the range", async () => {
    rangeOn({ lo: 2, hi: 9 });
    render(<OpticalGapByLevel g={{ ...settings, xCol: -1, yCol: 1 }} />);
    pickGroup();
    await waitFor(() => expect(bodyRows()).toHaveLength(2));
    expect(vi.mocked(taucFit).mock.calls.map(([r]) => [r.x, r.y])).toEqual([
      [[2, 3, 4, 5], [4, 6, 8, 10]],
      [[6, 7, 8, 9], [12, 14, 16, 18]],
    ]);
  });

  it("refuses only the level the range leaves too few points, naming it", async () => {
    rangeOn({ lo: 3, hi: 6 });
    render(<OpticalGapByLevel g={{ ...settings, xCol: -1, yCol: 1 }} />);
    pickGroup();
    await waitFor(() => expect(bodyRows()).toHaveLength(2));
    expect(vi.mocked(taucFit).mock.calls.map(([r]) => r.x)).toEqual([[3, 4, 5]]);
    expect(bodyRows()[1]!.textContent).toMatch(/Level 1: The optical gap range holds 1 point, fewer than the 3 the analysis needs/);
  });
});
