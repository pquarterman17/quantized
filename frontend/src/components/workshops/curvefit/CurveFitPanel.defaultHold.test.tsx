// A model may hold a parameter by default. Unticking that hold with no other hold has to be SENT
// (and saved), or the server holds the parameter again.

import { fireEvent, render, screen } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";

import { fitModel } from "../../../lib/api";
import { autoGuess, listFitModels } from "../../../lib/api/curvefit";
import { rowsFromFitSpec, rowsFromModel } from "../../../lib/fitParams";
import { fitSpecFromStepParams } from "../../../lib/fitStepDecode";
import { templateFitRequest } from "../../../lib/fitTemplateReplay";
import type { DataStruct, FitModel } from "../../../lib/types";
import { retainFitted } from "../../../store/curveFitSession";
import { recomputeStaleFits } from "../../../store/recalcFits";
import { useApp } from "../../../store/useApp";
import { modelsListed } from "../../../test/pickModel";
import CurveFitPanel from "./CurveFitPanel";
import { holdWire } from "./globalHold";

vi.mock("../../../lib/api", async (importOriginal) => ({
  ...(await importOriginal<typeof import("../../../lib/api")>()),
  fitModel: vi.fn(),
  reportEmit: vi.fn(),
}));
vi.mock("../../../lib/api/curvefit", async (importOriginal) => ({
  ...(await importOriginal<typeof import("../../../lib/api/curvefit")>()),
  autoGuess: vi.fn(),
  listFitModels: vi.fn(),
  bootstrapFit: vi.fn(),
}));

const DATA: DataStruct = {
  time: [0, 1, 2, 3, 4], values: [[1], [3], [5], [7], [9]], labels: ["y"], units: [""], metadata: {},
};
const HELD: FitModel = { name: "Linear", category: "polynomial", paramNames: ["m", "b"], nParams: 2, p0: [1, 0], lb: [null, null], ub: [null, null], hold: [false, true] };
const DS = { id: "d1", name: "run.dat", data: DATA };

beforeEach(() => {
  vi.clearAllMocks();
  localStorage.clear();
  retainFitted(null, null);
  vi.mocked(listFitModels).mockResolvedValue({ models: [HELD] });
  vi.mocked(autoGuess).mockResolvedValue({ p0: [0.3, 0.5] } as Awaited<ReturnType<typeof autoGuess>>);
  vi.mocked(fitModel).mockResolvedValue({
    params: [2, 1], errors: [0.1, 0.2], R2: 0.98, RMSE: 0.5, chiSqRed: 0.3, nPoints: 5, nFree: 2,
    yFit: [1, 3, 5, 7, 9], residuals: [0, 0, 0, 0, 0],
  });
  useApp.setState({
    datasets: [DS], activeId: "d1", xKey: null, yKeys: [0], seriesOrder: null, errKeys: {},
    fitOverlay: null, analysisResults: [], curveFitOpen: true, toolWindowLayout: {}, macroSteps: [],
  });
});

async function unholdAndFit() {
  render(<CurveFitPanel />);
  await modelsListed("Linear");
  fireEvent.click(screen.getByRole("tab", { name: /Setup/ }));
  if (!screen.queryByLabelText("Hold b fixed")) fireEvent.click(screen.getByRole("button", { name: /Start values & bounds/ }));
  fireEvent.click(screen.getByLabelText("Hold b fixed"));
  fireEvent.click(screen.getByRole("button", { name: "Fit" }));
  await screen.findByText("0.98000");
}

describe("unticking a model's default hold", () => {
  it("is sent, saved with the fit, and sent again by Recalculate", async () => {
    await unholdAndFit();
    expect(vi.mocked(fitModel).mock.calls[0]![0].fixed).toEqual([false, false]);
    const spec = useApp.getState().datasets[0]!.fitSpec!;
    expect(spec.fixed).toEqual([false, false]);
    expect(rowsFromFitSpec(HELD, spec).map((r) => r.fixed)).toEqual([false, false]);

    useApp.setState((s) => ({ datasets: s.datasets.map((d) => ({ ...d, fitStale: true })), staleFits: ["d1"] }));
    await recomputeStaleFits(useApp.setState, useApp.getState);
    expect(vi.mocked(fitModel).mock.calls.at(-1)![0].fixed).toEqual([false, false]);
  });

  it("is carried by a recorded step and by a saved fit template", async () => {
    const step = { model: "Linear", p0: [1, 0], fixed: [false, false], yKey: 0 };
    expect(fitSpecFromStepParams(step).fixed).toEqual([false, false]);
    const rows = rowsFromModel(HELD).map((r) => ({ ...r, start: "", fixed: false }));
    const { request } = await templateFitRequest(DS, { version: 1, model: "Linear", weight: "none", rows }, vi.fn());
    expect(request.fixed).toEqual([false, false]);
  });

  it("is sent by a global fit too", () => {
    const rows = rowsFromModel(HELD).map((r) => ({ ...r, fixed: false }));
    const parsed = { p0: [1, 0], lower: [-Infinity, -Infinity], upper: [Infinity, Infinity], fixed: [false, false] };
    expect(holdWire(rows, parsed, [false, false], HELD.hold)).toEqual({ p0: [null, null], fixed: [false, false] });
    expect(holdWire(rows, parsed, [false, false])).toEqual({}); // no default hold: unchanged
  });

  it("reopens a saved fit that recorded no flags with the model's holds", () => {
    expect(rowsFromFitSpec(HELD, { model: "Linear", yKey: 0, xKey: null, fittedAt: "" }).map((r) => r.fixed)).toEqual([false, true]);
  });
});
