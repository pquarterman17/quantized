// GlobalFitSection on the workbench shell (lane WB4): an out-of-date global fit
// says so and withholds Report / Show / the exportable table; refusals and job
// failures are distinct alerts.

import { fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";

import { compareDatasetsJob, globalFitJob, type DatasetCompareResult, type GlobalFitResult } from "../../../lib/api/globalFit";
import { reportEmit } from "../../../lib/api/report";
import { pollJob } from "../../../lib/jobs";
import type { DataStruct } from "../../../lib/types";
import { useApp } from "../../../store/useApp";
import GlobalFitSection from "./GlobalFitSection";
import type { GlobalModel } from "./useGlobalFit";

vi.mock("../../../lib/api/globalFit", () => ({ globalFitJob: vi.fn(), compareDatasetsJob: vi.fn() }));
vi.mock("../../../lib/api/report", () => ({ reportEmit: vi.fn() }));
vi.mock("../../../lib/jobs", async (importOriginal) => ({
  ...(await importOriginal<typeof import("../../../lib/jobs")>()),
  pollJob: vi.fn(),
  cancelJob: vi.fn(),
}));

const DATA: DataStruct = {
  time: [0, 1, 2], values: [[1, 2], [3, 5], [5, 8]], labels: ["A", "B"], units: ["", ""], metadata: {},
};
const MODEL: GlobalModel = { name: "Linear", paramNames: ["m", "b"], p0: [1, 0], lb: [null, null], ub: [null, null] };
const FIT: GlobalFitResult = {
  paramNames: ["m", "b"], params: [[2, 1], [3, 1]], errors: [[0.25, 0.5], [0.125, 0.5]],
  shared: [{ name: "b", paramIdx: 1, datasets: [0, 1], value: 1, error: 0.5 }],
  yFit: [[1, 3, 5], [2, 5, 8]], R2: [0.75, 0.5], RMSE: [0.1, 0.2], chiSqRed: 1, nTotal: 6, nFree: 3, exitFlag: 1,
};

beforeEach(() => {
  vi.clearAllMocks();
  vi.mocked(globalFitJob).mockResolvedValue({ job_id: "j1" });
  vi.mocked(pollJob).mockResolvedValue(FIT);
  useApp.setState({
    datasets: [{ id: "d1", name: "run.dat", data: DATA }],
    activeId: "d1", selectedIds: ["d1"], xKey: null, yKeys: [0, 1], seriesOrder: null, fitOverlay: null, reports: [],
  });
});

describe("GlobalFitSection freshness", () => {
  it("ticking a shared parameter after a fit marks it Out of date and withholds Report and Show", async () => {
    render(<GlobalFitSection model={MODEL} />);
    fireEvent.click(screen.getByRole("button", { name: "Fit globally" }));
    await screen.findByRole("table", { name: "Global fit per series" });
    expect(screen.queryByText(/Out of date/)).toBeNull();
    expect(screen.getByRole("button", { name: "Add to report" })).toBeEnabled();

    fireEvent.click(screen.getByLabelText("Share m across all series"));
    expect(await screen.findByText(/Out of date/)).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Add to report" })).toBeDisabled();
    expect(screen.getByRole("button", { name: "Show A fit" })).toBeDisabled();
    expect(reportEmit).not.toHaveBeenCalled();
    expect(globalFitJob).toHaveBeenCalledTimes(1); // an edit never refits

    fireEvent.click(screen.getByRole("button", { name: "Fit globally" }));
    await waitFor(() => expect(screen.queryByText(/Out of date/)).toBeNull());
    expect(screen.getByRole("button", { name: "Add to report" })).toBeEnabled();
  });

  it("fewer than two series is a refusal alert; a failed job is an error alert", async () => {
    render(<GlobalFitSection model={MODEL} />);
    fireEvent.click(screen.getByLabelText("Fit A"));
    fireEvent.click(screen.getByRole("button", { name: "Fit globally" }));
    expect(await screen.findByRole("alert")).toHaveAttribute("data-kind", "refusal");
    fireEvent.click(screen.getByLabelText("Fit A"));
    vi.mocked(pollJob).mockRejectedValueOnce(new Error("unconverged"));
    fireEvent.click(screen.getByRole("button", { name: "Fit globally" }));
    await waitFor(() => expect(screen.getByRole("alert")).toHaveAttribute("data-kind", "error"));
    expect(screen.getByRole("alert")).toHaveTextContent("unconverged");
  });
});

describe("GlobalFitSection dataset comparison", () => {
  it("Compare datasets shows the warnings and withholds the verdict and F-test of a flagged fit (pass 24 U4)", async () => {
    const note = "the separate fit stalled: do not read the F-test";
    const cmp: DatasetCompareResult = {
      test: { F: 12.5, dfNum: 2, dfDen: 10, p: 0.002 },
      shared: { rss: 30, n: 6, nParams: 3, df: 3, aic: 1, aicc: 2, bic: 3 },
      separate: { rss: 10, n: 6, nParams: 4, df: 2, aic: 0, aicc: 1, bic: 2 },
      sharedParams: ["m", "b"], conclusion: "separate", paramNames: ["m", "b"], warnings: [note],
    };
    vi.mocked(compareDatasetsJob).mockResolvedValue({ job_id: "c1" });
    vi.mocked(pollJob).mockResolvedValue(cmp);
    render(<GlobalFitSection model={MODEL} />);
    fireEvent.click(screen.getByRole("button", { name: "Compare datasets" }));
    const group = await screen.findByRole("group", { name: "Dataset comparison" });
    const warning = within(group).getByRole("alert");
    expect(warning).toHaveTextContent(note);
    const verdict = within(group).getByText(/No verdict/);
    expect(warning.compareDocumentPosition(verdict) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
    expect(within(group).queryByText(/Reject one shared value/)).toBeNull();
    expect(within(group).queryByText(/F\(2, 10\)/)).toBeNull();
    expect(within(group).getByText(/F-test withheld/)).toBeInTheDocument();
  });

  it("shows no warning block when the comparison has none", async () => {
    vi.mocked(compareDatasetsJob).mockResolvedValue({ job_id: "c2" });
    vi.mocked(pollJob).mockResolvedValue({
      test: { F: 1, dfNum: 2, dfDen: 10, p: 0.5 },
      shared: { rss: 30, n: 6, nParams: 3, df: 3, aic: 1, aicc: 2, bic: 3 },
      separate: { rss: 29, n: 6, nParams: 4, df: 2, aic: 0, aicc: 1, bic: 2 },
      sharedParams: ["m", "b"], conclusion: "shared", paramNames: ["m", "b"],
    } satisfies DatasetCompareResult);
    render(<GlobalFitSection model={MODEL} />);
    fireEvent.click(screen.getByRole("button", { name: "Compare datasets" }));
    const group = await screen.findByRole("group", { name: "Dataset comparison" });
    expect(within(group).queryByRole("alert")).toBeNull();
  });

  it("a held comparison whose shared fit stopped short shows that fit's warning next to it (real panel, request carries the hold)", async () => {
    const stop = "optimizer stopped: Maximum number of iterations has been exceeded";
    const cmp: DatasetCompareResult = {
      test: { F: 12.5, dfNum: 1, dfDen: 10, p: 0.002 },
      shared: { rss: 30, n: 6, nParams: 1, df: 5, aic: 1, aicc: 2, bic: 3 },
      separate: { rss: 10, n: 6, nParams: 2, df: 4, aic: 0, aicc: 1, bic: 2 },
      sharedParams: ["m"], conclusion: "separate", paramNames: ["m", "b"],
      sharedFit: { exitFlag: 0, warnings: [stop] }, separateFit: { exitFlag: 1, warnings: [] },
    };
    vi.mocked(compareDatasetsJob).mockResolvedValue({ job_id: "c3" });
    vi.mocked(pollJob).mockResolvedValue(cmp);
    render(<GlobalFitSection model={MODEL} />);
    fireEvent.click(screen.getByLabelText("Hold b fixed"));
    fireEvent.click(screen.getByRole("button", { name: "Compare datasets" }));
    const group = await screen.findByRole("group", { name: "Dataset comparison" });
    expect(vi.mocked(compareDatasetsJob).mock.calls[0][0].fixed).toEqual([false, true]);
    expect(within(group).getByRole("alert", { name: "shared fit warnings" })).toHaveTextContent(stop);
    expect(within(group).queryByRole("alert", { name: "separate fit warnings" })).toBeNull();
    expect(within(group).getByText(/No verdict/)).toBeInTheDocument();
    expect(within(group).queryByText(/Reject one shared value/)).toBeNull();
  });
});
