// Pass 20 U6: Outlier screening on a sheet with too few values refuses in the panel's own words and sends NO request
// (it showed the route's raw "grubbs_test needs at least 3 finite observations", with a 422 in the console). The sentence
// is `outlierMinimumRefusal`, one predicate per method; every case drives the real panel and its Method picker.

import { fireEvent, render, screen } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";

import type { DataStruct } from "../../../lib/types";
import { useAnalysisSelection } from "../../../store/analysisSelection";
import { useOutlierScreeningStore } from "../../../store/outlierScreening";
import { useApp } from "../../../store/useApp";
import { outlierMinimumRefusal } from "./outlierMinimum";
import OutlierScreeningPanel from "./OutlierScreeningPanel";

const { grubbsMock, rosnerMock, dixonMock, madMock } = vi.hoisted(() => ({ grubbsMock: vi.fn(), rosnerMock: vi.fn(), dixonMock: vi.fn(), madMock: vi.fn() }));
vi.mock("../../../lib/api", async (importOriginal) => ({
  ...(await importOriginal<typeof import("../../../lib/api")>()),
  statsGrubbs: grubbsMock, statsRosner: rosnerMock, statsDixonQ: dixonMock, statsMadOutliers: madMock,
}));

const sheet = (ys: number[]): DataStruct => ({ time: ys.map((_, i) => i), values: ys.map((y) => [y]), labels: ["y"], units: [""], metadata: { x_column_name: "T" } });
const seed = (ys: number[]) => useApp.setState({ datasets: [{ id: "d1", name: "two.dat", data: sheet(ys) }], activeId: "d1", status: "", selection: null, analysisResults: [], history: [], future: [] });
const none = () => [grubbsMock, rosnerMock, dixonMock, madMock].forEach((m) => expect(m).not.toHaveBeenCalled());

beforeEach(() => {
  vi.clearAllMocks();
  useOutlierScreeningStore.setState({ open: true });
  useAnalysisSelection.setState({ toolId: null, selection: null, offeredRanges: {} });
});

describe("the predicate", () => {
  it("is the route's own limits, said in the panel's words", () => {
    expect(outlierMinimumRefusal("grubbs", 2, 2)).toBe("Grubbs' test needs at least 3 values; this selection has 2");
    expect(outlierMinimumRefusal("grubbs", 3, 2)).toBeNull();
    expect(outlierMinimumRefusal("rosner", 3, 2)).toBe("Rosner's generalized ESD test for k = 2 needs at least 4 values; this selection has 3");
    expect(outlierMinimumRefusal("rosner", 4, 2)).toBeNull();
    expect(outlierMinimumRefusal("dixon-q", 2, 2)).toBe("Dixon's Q test needs at least 3 values; this selection has 2");
    expect(outlierMinimumRefusal("dixon-q", 31, 2)).toBe("Dixon's Q test needs 3 to 30 values; this selection has 31");
    expect(outlierMinimumRefusal("mad", 1, 2)).toBe("The MAD screen needs at least 2 values; this selection has 1");
    expect(outlierMinimumRefusal("mad", 2, 2)).toBeNull();
  });
});

describe("OutlierScreeningPanel on a 2-row sheet", () => {
  it("says so in its own words and sends no request", async () => {
    seed([1, 2]);
    render(<OutlierScreeningPanel />);
    expect(await screen.findByText("Grubbs' test needs at least 3 values; this selection has 2")).toBeInTheDocument();
    expect(screen.queryByText(/grubbs_test needs/)).toBeNull();
    await new Promise((r) => setTimeout(r, 30));
    none();
  });

  it("counts finite values only: a blank cell is not a value", async () => {
    seed([1, 2, Number.NaN]);
    render(<OutlierScreeningPanel />);
    expect(await screen.findByText("Grubbs' test needs at least 3 values; this selection has 2")).toBeInTheDocument();
    none();
  });

  it("each method refuses by its own limit, and a bigger sheet runs again", async () => {
    seed([1, 2, 3]);
    grubbsMock.mockResolvedValue({ G: 1, G_critical: 2, flagged: false, flagged_indices: [], index: 0, value: 1, tail: "two-sided", alpha: 0.05, N: 3, excluded_indices: [], method: "Grubbs" });
    render(<OutlierScreeningPanel />);
    await screen.findByText(/G = 1/); // 3 values: Grubbs runs, and its result is on screen
    expect(grubbsMock).toHaveBeenCalled();
    fireEvent.change(screen.getByLabelText("Method"), { target: { value: "rosner" } });
    expect(await screen.findByText("Rosner's generalized ESD test for k = 2 needs at least 4 values; this selection has 3")).toBeInTheDocument();
    expect(rosnerMock).not.toHaveBeenCalled();
  });
});
