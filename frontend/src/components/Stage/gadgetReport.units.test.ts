import { describe, expect, it, vi } from "vitest";

import type { DataStruct } from "../../lib/types";
import { reportEmit } from "../../lib/api";
import { addGadgetReport, gadgetAxisUnits } from "./gadgetReport";

vi.mock("../../lib/api", () => ({ reportEmit: vi.fn(async () => ({ report: {} })) }));
vi.mock("../../store/addReportWithProvenance", () => ({ addReportWithProvenance: vi.fn() }));

const data = (units: string[]): DataStruct => ({
  time: [0, 1, 2], values: [[1, 5], [2, 6], [3, 7]], labels: ["x", "y"], units, metadata: {},
});

const VIEW = { xKey: 0, yKeys: [1], seriesOrder: null, hiddenChannels: [] };

describe("gadgetAxisUnits", () => {
  it("names the units of the curve the gadget ran on", () => {
    expect(gadgetAxisUnits({ id: "d", name: "n", data: data(["deg", "cps"]) } as never, VIEW)).toEqual({ xUnit: "deg", yUnit: "cps" });
  });
  it("leaves out a blank unit", () => {
    expect(gadgetAxisUnits({ id: "d", name: "n", data: data(["deg", ""]) } as never, VIEW)).toEqual({ xUnit: "deg" });
  });
});

describe("addGadgetReport", () => {
  it("writes the quick fit's parameters under the model's names", async () => {
    const active = { id: "d", name: "n", data: data(["deg", "cps"]) } as never;
    await addGadgetReport({
      active, roi: [0, 2], mode: "fit", model: "Linear", view: VIEW, integrateResult: null, statsResult: null,
      fitResult: { params: [2, 1], errors: [0.1, 0.1], paramNames: ["m", "b"] } as never,
    });
    expect(vi.mocked(reportEmit).mock.calls[0]![0]).toMatchObject({ param_names: ["m", "b"] });
  });
});
