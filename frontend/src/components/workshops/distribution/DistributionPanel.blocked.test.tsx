// Pass 17 U6: after the active sheet changes under a column pick that no longer exists, "Review inputs" reads
// blocked and the column "missing". The panel must then show NO result (it used to keep a "Distribution: x" result
// book, titled by a fallback column the picks do not name). One predicate, `resultBlocked`, gates every
// own-pick statistics panel; this drives the real Distribution panel.

import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";

import { statsDescriptive } from "../../../lib/api/statsDescriptive";
import { reportEmit, statsFitDistributions, statsHistogram, statsShapiro } from "../../../lib/api";
import type { DataStruct } from "../../../lib/types";
import { useApp } from "../../../store/useApp";
import { resultBlocked } from "../analysisselection/BlockedResultNote";
import DistributionPanel from "./DistributionPanel";

vi.mock("../../../lib/api", () => ({ statsHistogram: vi.fn(), statsShapiro: vi.fn(), statsFitDistributions: vi.fn(), reportEmit: vi.fn() }));
vi.mock("../../../lib/api/statsCi", () => ({ statsConfidenceIntervals: vi.fn(() => new Promise(() => undefined)) }));
vi.mock("../../../lib/api/statsDescriptive", () => ({ statsDescriptive: vi.fn() }));

const TWO: DataStruct = { time: [0, 1, 2, 3, 4, 5], values: [[10, 1], [20, 2], [30, 3], [40, 4], [50, 5], [60, 6]], labels: ["a", "b"], units: ["", ""], metadata: { x_column_name: "T" } };
const ONE: DataStruct = { time: [0, 1, 2, 3], values: [[1], [2], [3], [4]], labels: ["A"], units: [""], metadata: { x_column_name: "x" } };

beforeEach(() => {
  vi.clearAllMocks();
  vi.mocked(statsHistogram).mockResolvedValue({ counts: [2, 2, 2], centers: [15, 35, 55], edges: [10, 30, 50, 70], n_bins: 3, n: 6 });
  vi.mocked(statsDescriptive).mockResolvedValue({ N: 6, mean: 35, median: 35, std: 18.7, min: 10, max: 60, q1: 20, q3: 50 });
  vi.mocked(statsShapiro).mockResolvedValue({ W: 0.95, p: 0.7, N: 6 });
  vi.mocked(statsFitDistributions).mockResolvedValue({ fits: [], best: null, skipped: [] } as never);
  vi.mocked(reportEmit).mockResolvedValue({ report: { title: "t", sections: [] } });
  useApp.setState({ datasets: [{ id: "d1", name: "two.dat", data: TWO }], activeId: "d1", selection: null, distributionOpen: true, reports: [], status: "", analysisResults: [], history: [], future: [] });
});

describe("a blocked Review inputs hides the result", () => {
  it("a stale column pick shows the blocked review and no result for another column", async () => {
    render(<DistributionPanel />);
    await screen.findByLabelText("histogram");
    const column = screen.getAllByRole("combobox").find((e) => e.getAttribute("aria-label") !== "Preset") as HTMLElement;
    fireEvent.change(column, { target: { value: "1" } }); // response "b"
    await waitFor(() => expect(screen.getByText("Distribution: b")).toBeInTheDocument());
    useApp.setState({ datasets: [{ id: "d2", name: "one.dat", data: ONE }], activeId: "d2" }); // the pick (index 1) no longer exists
    expect(await screen.findByText("blocked")).toBeInTheDocument();
    expect(await screen.findByTestId("result-blocked")).toBeInTheDocument();
    expect(screen.queryByText(/^Distribution: /)).toBeNull();
    expect(screen.queryByLabelText("histogram")).toBeNull();
  });

  it("an unblocked panel shows its result and no note", async () => {
    render(<DistributionPanel />);
    expect(await screen.findByLabelText("histogram")).toBeInTheDocument();
    expect(screen.queryByTestId("result-blocked")).toBeNull();
  });

  it("the predicate: null inputs (a tool that reads no worksheet) are never blocked", () => {
    expect(resultBlocked(null)).toBe(false);
  });
});
