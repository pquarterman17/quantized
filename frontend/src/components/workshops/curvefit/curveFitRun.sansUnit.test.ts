// The small-angle models take Q in 1/Å: Curve Fit converts nothing, so a worksheet whose X reads as 1/nm is refused
// (it used to be fitted as it was, and the radius came back ten times too small under its "Å" label).

import { beforeEach, describe, expect, it, vi } from "vitest";

import { fitModel } from "../../../lib/api";
import { replayResolution, sansQRefusal } from "../../../lib/fitResolution";
import { templateFitRequest } from "../../../lib/fitTemplateReplay";
import type { FitTemplateSettings } from "../../../lib/fitTemplates";
import type { Dataset } from "../../../lib/types";
import { useAnalysisSelection } from "../../../store/analysisSelection";
import { useApp } from "../../../store/useApp";
import { fitOnce, FitRefusal, guessFit } from "./curveFitRun";

vi.mock("../../../lib/api", () => ({ fitModel: vi.fn(), fetchBookData: vi.fn() }));
vi.mock("../../../lib/api/curvefit", () => ({ autoGuess: vi.fn(), listFitModels: vi.fn(), bootstrapFit: vi.fn() }));

const sheet = (unit: string): Dataset => ({
  id: "nm", name: "beamline",
  data: { time: [0.1, 0.2, 0.3], values: [[9], [5], [2]], labels: ["I"], units: [""], metadata: { x_column_name: "Q", x_column_unit: unit } },
});

beforeEach(() => {
  vi.mocked(fitModel).mockReset();
  useAnalysisSelection.setState({ toolId: null, selection: null });
  useApp.setState({ datasets: [sheet("1/nm")], activeId: "nm", xKey: null, yKeys: [0], seriesOrder: null, errKeys: {}, analysisResults: [], fitOverlay: null });
});

describe("Curve Fit of a small-angle model on Q in 1/nm", () => {
  it("refuses Guess and Fit, pointing to the Small-angle window, and calls no route", async () => {
    await expect(guessFit("nm", "SANS sphere")).rejects.toThrow(FitRefusal);
    await expect(fitOnce({ activeId: "nm", modelName: "SANS sphere", model: undefined, paramRows: [], weightingFor: () => ({ mode: "none" }), onFitted: () => {}, setWeightNote: () => {} }))
      .rejects.toThrow(/1\/nm.*Small-angle scattering window/);
    expect(vi.mocked(fitModel).mock.calls).toEqual([]);
  });
  it("refuses a saved fit's replay the same way", () => {
    expect(() => replayResolution(sheet("nm^-1"), { model: "SANS sphere", xKey: null }, [0, 1, 2])).toThrow(/1\/nm/);
  });
  it("refuses a fit template run as a pipeline step", async () => {
    const template = { model: "SANS sphere", weight: "none", rows: [] } as unknown as FitTemplateSettings;
    await expect(templateFitRequest(sheet("1/nm"), template)).rejects.toThrow(/1\/nm/);
    await expect(templateFitRequest(sheet("1/Å"), template)).resolves.toMatchObject({ request: { model: "SANS sphere" } });
  });
  it("leaves 1/Å data, unstated units and other models alone", () => {
    expect(sansQRefusal(sheet("1/Å"), "SANS sphere", null)).toBeNull();
    expect(sansQRefusal(sheet(""), "SANS sphere", null)).toBeNull();
    expect(sansQRefusal(sheet("1/nm"), "Gaussian", null)).toBeNull();
    expect(sansQRefusal(sheet("1/nm"), ["Linear", "SANS cylinder"], null)).toMatch(/^SANS cylinder needs Q in 1\/Å/);
  });
});
