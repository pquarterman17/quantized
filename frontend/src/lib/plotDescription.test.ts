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
  it("reads a date axis as dates, and a date-only span as days", () => {
    const at = (x: number[], xIsDate: PlotPayload["xIsDate"]) => describePlot({ ...P, data: [x, [1, 2]], series: [P.series[0]!], xUnit: "s", xIsDate });
    expect(at([1700000000, 1700086400], true)).toContain("X from 2023-11-14 22:13:20 to 2023-11-15 22:13:20 UTC.");
    expect(at([1699920000, 1700006400], "date")).toContain("X from 2023-11-14 to 2023-11-15.");
    expect(at([3600, 7200.5], "clock")).toContain("X from 01:00:00 to 02:00:00.500.");
    // a clock cannot tell a day apart from none: the seconds, with their unit
    expect(at([0, 86400], "clock")).toContain("X from 0 to 86400 s.");
  });
  it("gives a narrow range on a large offset two different ends", () => {
    const x = describePlot({ ...P, data: [[1000.01, 1000.02], [1700000000, 1700000001]], series: [P.series[0]!] });
    expect(x).toContain("X from 1000.01 to 1000.02 Oe.");
    expect(x).toContain("up (emu), 1700000000 to 1700000001.");
  });
  it("reads a date Y axis (Y1 and Y2) as dates", () => {
    const d = describePlot({ ...P, data: [[0, 1], [0, 86400], [86400, 172800]], series: [P.series[0]!, { ...P.series[1]!, axis: 1 }], yIsDate: "date", yTimes: { 2: { is: "date" } } });
    expect(d).toContain("up, 1970-01-01 to 1970-01-02; down, 1970-01-02 to 1970-01-03.");
  });
});
