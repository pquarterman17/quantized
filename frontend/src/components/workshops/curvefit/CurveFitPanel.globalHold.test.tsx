// Pass 24 U3: Global fit and Compare datasets had no Hold control, so min = max was the only way to "hold" a value and
// it ended in a non-finite residual (Compare datasets) or an unexplained "did not converge" (Fit globally). This drives
// the real panel: the Hold column reaches both requests as `fixed` (with its value in `p0` and the other blank starts
// automatic), a free min = max is refused before the run with the route's wording, and the held fit's own warnings
// (the stalled-start check of #1294, the optimizer's reason) are shown.

import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";

import { listFitModels } from "../../../lib/api/curvefit";
import { compareDatasetsJob, globalFitJob, type GlobalFitResult } from "../../../lib/api/globalFit";
import { pollJob } from "../../../lib/jobs";
import type { DataStruct } from "../../../lib/types";
import { useApp } from "../../../store/useApp";
import CurveFitPanel from "./CurveFitPanel";

vi.mock("../../../lib/api", async (importOriginal) => ({
  ...(await importOriginal<typeof import("../../../lib/api")>()),
  fitModel: vi.fn(), fetchBookData: vi.fn(), reportEmit: vi.fn(),
}));
vi.mock("../../../lib/api/curvefit", async (importOriginal) => ({
  ...(await importOriginal<typeof import("../../../lib/api/curvefit")>()),
  listFitModels: vi.fn(),
}));
vi.mock("../../../lib/api/globalFit", () => ({ globalFitJob: vi.fn(), compareDatasetsJob: vi.fn() }));
vi.mock("../../../lib/jobs", async (importOriginal) => ({
  ...(await importOriginal<typeof import("../../../lib/jobs")>()),
  pollJob: vi.fn(), cancelJob: vi.fn(),
}));

const DATA: DataStruct = {
  time: [0, 1, 2], values: [[1, 2], [3, 5], [5, 8]], labels: ["A", "B"], units: ["", ""], metadata: {},
};
const FIT: GlobalFitResult = {
  paramNames: ["m", "b"], params: [[2, 1], [3, 1]], errors: [[0.25, 0], [0.125, 0]], shared: [],
  yFit: [[1, 3, 5], [2, 5, 8]], R2: [0.75, 0.5], RMSE: [0.1, 0.2], chiSqRed: 1.5, nTotal: 6, nFree: 2, exitFlag: 1,
};

type Req = { p0?: (number | null)[]; fixed?: boolean[]; lower?: (number | null)[]; upper?: (number | null)[] };
const lastRequest = (job: unknown) => (job as { mock: { calls: unknown[][] } }).mock.calls.at(-1)![0] as Req;
const field = (title: RegExp, i: number) => screen.getAllByTitle(title)[i] as HTMLInputElement;
const open = async () => {
  render(<CurveFitPanel />);
  fireEvent.click(await screen.findByRole("button", { name: "Global fit" }));
  await waitFor(() => expect(screen.getAllByTitle(/Lower bound/)).toHaveLength(2));
};

beforeEach(() => {
  vi.clearAllMocks();
  vi.mocked(listFitModels).mockResolvedValue({
    models: [{ name: "Linear", category: "polynomial", paramNames: ["m", "b"], nParams: 2, p0: [1, 0], lb: [null, null], ub: [null, null] }],
  });
  vi.mocked(globalFitJob).mockResolvedValue({ job_id: "g1" });
  vi.mocked(compareDatasetsJob).mockResolvedValue({ job_id: "c1" });
  vi.mocked(pollJob).mockRejectedValue(new Error("stop here: the request is under test"));
  useApp.setState({
    datasets: [{ id: "d1", name: "run.dat", data: DATA }], activeId: "d1", xKey: null, yKeys: [0, 1], seriesOrder: null,
    errKeys: {}, fitOverlay: null, curveFitOpen: true,
  });
});

describe("the Hold column of Global fit and Compare datasets", () => {
  it("every parameter has a Hold box, off by default, and a plain run sends no `fixed`", async () => {
    await open();
    expect(screen.getByLabelText("Hold m fixed")).not.toBeChecked();
    expect(screen.getByLabelText("Hold b fixed")).not.toBeChecked();
    fireEvent.click(screen.getByRole("button", { name: "Fit globally" }));
    await screen.findByText(/stop here/);
    expect(globalFitJob).toHaveBeenCalledTimes(1);
    expect(lastRequest(globalFitJob).fixed).toBeUndefined();
    expect(lastRequest(globalFitJob).p0).toBeUndefined();
  });

  it("a held parameter goes as `fixed` at its typed value; the other starts stay automatic (null)", async () => {
    await open();
    fireEvent.click(screen.getByLabelText("Hold b fixed"));
    fireEvent.change(field(/Starting value for every series/, 1), { target: { value: "2.5" } });
    fireEvent.click(screen.getByRole("button", { name: "Fit globally" }));
    await screen.findByText(/stop here/);
    expect(globalFitJob).toHaveBeenCalledTimes(1);
    expect(lastRequest(globalFitJob)).toMatchObject({ fixed: [false, true], p0: [null, 2.5] });
  });

  it("a held parameter with a blank start is held at the model default, and Compare datasets sends the same", async () => {
    await open();
    fireEvent.click(screen.getByLabelText("Hold b fixed"));
    fireEvent.click(screen.getByRole("button", { name: "Compare datasets" }));
    await screen.findByText(/stop here/);
    expect(compareDatasetsJob).toHaveBeenCalledTimes(1);
    expect(lastRequest(compareDatasetsJob)).toMatchObject({ fixed: [false, true], p0: [null, 0] });
    expect(globalFitJob).not.toHaveBeenCalled();
  });

  it("a typed start of a free parameter beside a hold is kept", async () => {
    await open();
    fireEvent.click(screen.getByLabelText("Hold b fixed"));
    fireEvent.change(field(/Starting value for every series/, 0), { target: { value: "7" } });
    fireEvent.click(screen.getByRole("button", { name: "Fit globally" }));
    await screen.findByText(/stop here/);
    expect(globalFitJob).toHaveBeenCalledTimes(1);
    expect(lastRequest(globalFitJob)).toMatchObject({ fixed: [false, true], p0: [7, 0] });
  });

  it("holding every parameter is refused before the run", async () => {
    await open();
    fireEvent.click(screen.getByLabelText("Hold m fixed"));
    fireEvent.click(screen.getByLabelText("Hold b fixed"));
    fireEvent.click(screen.getByRole("button", { name: "Fit globally" }));
    expect(await screen.findByText(/every parameter is held/)).toBeInTheDocument();
    expect(globalFitJob).not.toHaveBeenCalled();
  });

  it("a held start outside its bounds is refused, not silently moved", async () => {
    await open();
    fireEvent.click(screen.getByLabelText("Hold b fixed"));
    fireEvent.change(field(/Lower bound/, 1), { target: { value: "1" } });
    fireEvent.click(screen.getByRole("button", { name: "Fit globally" }));
    expect(await screen.findByText(/b: held at 0, outside its bounds/)).toBeInTheDocument();
    expect(globalFitJob).not.toHaveBeenCalled();
  });
});

describe("min = max on a free parameter", () => {
  const collapse = () => {
    fireEvent.change(field(/Lower bound/, 0), { target: { value: "2" } });
    fireEvent.change(field(/Upper bound/, 0), { target: { value: "2" } });
  };

  it.each(["Fit globally", "Compare datasets"])("%s refuses it before any request, saying how to hold it", async (button) => {
    await open();
    collapse();
    fireEvent.click(screen.getByRole("button", { name: button }));
    expect(await screen.findByText(/m: min equals max \(2\).*tick Hold to hold it at that value, or widen the range/)).toBeInTheDocument();
    expect(globalFitJob).not.toHaveBeenCalled();
    expect(compareDatasetsJob).not.toHaveBeenCalled();
  });

  it("ticking Hold on it (start = that value) sends the held fit instead", async () => {
    await open();
    collapse();
    fireEvent.click(screen.getByLabelText("Hold m fixed"));
    fireEvent.change(field(/Starting value for every series/, 0), { target: { value: "2" } });
    fireEvent.click(screen.getByRole("button", { name: "Fit globally" }));
    await screen.findByText(/stop here/);
    expect(globalFitJob).toHaveBeenCalledTimes(1);
    expect(lastRequest(globalFitJob)).toMatchObject({ fixed: [true, false], p0: [2, null], lower: [2, null], upper: [2, null] });
  });
});

describe("what a held or unconverged global fit says", () => {
  it("shows the stalled-start warning of a held fit (#1294) and the reason it did not converge", async () => {
    vi.mocked(pollJob).mockResolvedValue({
      ...FIT, exitFlag: 0,
      warnings: [
        "optimizer stopped: Maximum number of iterations has been exceeded",
        "parameter m (series 2) ended on its lower bound 0: widen that bound or start away from it",
        "stalled from the start: a different start reaches a residual 40x lower",
      ],
    });
    await open();
    fireEvent.click(screen.getByLabelText("Hold b fixed"));
    fireEvent.click(screen.getByRole("button", { name: "Fit globally" }));
    const alert = await screen.findByText(/Fit did not converge/);
    expect(alert.textContent).toContain("optimizer stopped: Maximum number of iterations has been exceeded");
    expect(alert.textContent).toContain("parameter m (series 2) ended on its lower bound 0");
    expect(alert.textContent).toContain("stalled from the start");
  });
});
