// A statistics batch table shows N / mean / bounds with no unit beside them, so a worksheet whose column is in
// another unit (kcts next to cts) is an error row with the plain reason, not a row in the same table.
import { describe, expect, it } from "vitest";

import { distributionBatchItem } from "../components/workshops/distribution/DistributionBatchSection";
import { fitYByXBatchItem } from "../components/workshops/fityx/FitYByXBatchSection";
import { columnByNameUnit, unitOfColumn } from "./statsBatchColumns";
import type { Dataset } from "./types";

function sheet(units: string[], xUnit = "deg"): Dataset {
  return {
    id: "s", name: "s",
    data: {
      time: [0, 1, 2, 3], values: [[1, 2], [2, 3], [3, 5], [4, 4]],
      labels: ["a", "signal"], units, metadata: { x_column_name: "tth", x_column_unit: xUnit },
    },
  };
}

describe("columnByNameUnit", () => {
  it("takes a column of the same unit, and one that states none", () => {
    expect(columnByNameUnit(sheet(["", "cts"]).data, "signal", "cts")).toBe(1);
    expect(columnByNameUnit(sheet(["", ""]).data, "signal", "cts")).toBe(1);
    expect(columnByNameUnit(sheet(["", "cts"]).data, "signal", "")).toBe(1);
  });
  it("refuses another unit with the plain reason", () => {
    expect(() => columnByNameUnit(sheet(["", "kcts"]).data, "signal", "cts")).toThrow("needs signal (cts); this sheet has signal (kcts)");
  });
  it("reads the X axis unit for the X axis name", () => {
    expect(unitOfColumn(sheet(["", "cts"], "rad").data, "tth")).toBe("rad");
    expect(() => columnByNameUnit(sheet(["", "cts"], "rad").data, "tth", "deg")).toThrow("needs tth (deg); this sheet has tth (rad)");
  });
});

describe("the statistics batch items", () => {
  it("Distribution: a kcts worksheet is an error row before anything is computed", async () => {
    await expect(distributionBatchItem(sheet(["", "kcts"]), "signal", "cts")).rejects.toThrow("needs signal (cts); this sheet has signal (kcts)");
  });
  it("Fit Y by X: either column in another unit is refused", async () => {
    const s = { xName: "a", yName: "signal", kind: "bivariate" as const, order: 1 };
    await expect(fitYByXBatchItem(sheet(["", "kcts"]), { ...s, yUnit: "cts" })).rejects.toThrow("needs signal (cts)");
    await expect(fitYByXBatchItem(sheet(["V", "cts"]), { ...s, xUnit: "mV" })).rejects.toThrow("needs a (mV); this sheet has a (V)");
  });
});
