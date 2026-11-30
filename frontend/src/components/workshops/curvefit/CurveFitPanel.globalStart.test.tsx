// Global fit and Compare datasets share one parameter table, and its Start column is what the user types a start
// into: a typed start reaches the request of BOTH runs (`p0`), and an untouched table sends none (the backend then
// guesses a start per series). Pass 23 could not find start fields here; this pins that they are there and live.

import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";

import { listFitModels } from "../../../lib/api/curvefit";
import { compareDatasetsJob, globalFitJob } from "../../../lib/api/globalFit";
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

const startFields = () => screen.getAllByTitle(/Starting value for every series/) as HTMLInputElement[];
const lastRequest = (job: unknown) => (job as { mock: { calls: unknown[][] } }).mock.calls.at(-1)![0] as { p0?: number[] };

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

describe("Global fit and Compare datasets take typed starts", () => {
  it("Global fit sends the typed start as p0, and none when the table is untouched", async () => {
    render(<CurveFitPanel />);
    fireEvent.click(await screen.findByRole("button", { name: "Global fit" }));
    await waitFor(() => expect(startFields()).toHaveLength(2));
    fireEvent.click(screen.getByRole("button", { name: "Fit globally" }));
    await waitFor(() => expect(screen.getAllByText(/stop here/)).toHaveLength(1));
    expect(globalFitJob).toHaveBeenCalledTimes(1);
    expect(lastRequest(globalFitJob).p0).toBeUndefined();
    fireEvent.change(startFields()[0]!, { target: { value: "7" } });
    fireEvent.click(screen.getByRole("button", { name: "Fit globally" }));
    await waitFor(() => expect(lastRequest(globalFitJob).p0).toEqual([7, 0])); // the first request had none, so this is the second
    expect(globalFitJob).toHaveBeenCalledTimes(2);
  });

  it("Compare datasets sends the same typed start", async () => {
    render(<CurveFitPanel />);
    fireEvent.click(await screen.findByRole("button", { name: "Global fit" }));
    await waitFor(() => expect(startFields()).toHaveLength(2));
    fireEvent.change(startFields()[1]!, { target: { value: "-3" } });
    fireEvent.click(screen.getByRole("button", { name: "Compare datasets" }));
    await waitFor(() => expect(screen.getAllByText(/stop here/)).toHaveLength(1));
    expect(compareDatasetsJob).toHaveBeenCalledTimes(1);
    expect(lastRequest(compareDatasetsJob).p0).toEqual([1, -3]);
    expect(globalFitJob).not.toHaveBeenCalled();
  });
});
