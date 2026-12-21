import { describe, expect, it } from "vitest";

import type { DataStruct } from "../../lib/types";
import { gadgetAxisUnits } from "./gadgetReport";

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
