import { beforeEach, describe, expect, it } from "vitest";

import type { DataStruct } from "../../lib/types";
import { useApp } from "../../store/useApp";
import { gadgetAxisUnits } from "./gadgetReport";

const data = (units: string[]): DataStruct => ({
  time: [0, 1, 2], values: [[1, 5], [2, 6], [3, 7]], labels: ["x", "y"], units, metadata: {},
});

beforeEach(() => {
  useApp.setState({ xKey: 0, yKeys: [1], seriesOrder: null, hiddenChannels: [] });
});

describe("gadgetAxisUnits", () => {
  it("names the units of the curve the gadget ran on", () => {
    expect(gadgetAxisUnits({ id: "d", name: "n", data: data(["deg", "cps"]) } as never)).toEqual({ xUnit: "deg", yUnit: "cps" });
  });
  it("leaves out a blank unit", () => {
    expect(gadgetAxisUnits({ id: "d", name: "n", data: data(["deg", ""]) } as never)).toEqual({ xUnit: "deg" });
  });
});
