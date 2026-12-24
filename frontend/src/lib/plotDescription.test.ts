import { describe, expect, it } from "vitest";

import type { PlotPayload } from "./plotdata";
import { describePlot } from "./plotDescription";

const P: PlotPayload = {
  data: [[0, 5, 10], [1, null, 3], [-2, 0, 2]],
  series: [{ label: "up", unit: "emu" }, { label: "down", unit: "" }],
  xLabel: "H",
  xUnit: "Oe",
};

describe("describePlot", () => {
  it("names the series with their ranges, the x range and the data table", () => {
    expect(describePlot(P)).toBe("2 series over 3 points. X from 0 to 10 Oe. up (emu), 1 to 3; down, -2 to 2. The numbers are in the worksheet (command: Show worksheet).");
  });
  it("leaves hidden series out and says when nothing is plotted", () => {
    expect(describePlot(P, [true, false])).toContain("1 series");
    expect(describePlot(P, [true, false])).not.toContain("up (emu)");
    expect(describePlot(null)).toBe("Nothing is plotted.");
  });
});
