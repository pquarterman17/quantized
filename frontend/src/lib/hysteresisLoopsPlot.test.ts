import { describe, expect, it } from "vitest";

import type { HysteresisLoopEntry } from "./api/magnetometry";
import { loopsPlotData } from "./hysteresisLoopsPlot";

const loop = (index: number, start: number, stop: number, t: number): HysteresisLoopEntry => ({
  index, start, stop, n: stop - start, how: "held", held: { Temperature: t }, cycle: 0, summary: null, error: null,
});

describe("loopsPlotData", () => {
  it("draws one series per loop, each only on its own rows and named by its level", () => {
    const h = [1, 0, -1, -1, 0, 1];
    const m = [10, 11, 12, 20, 21, 22];
    const data = loopsPlotData(h, m, [loop(0, 0, 3, 2), loop(1, 3, 6, 4)], {
      field: "Magnetic Field", hUnit: "Oe", moment: "Moment", mUnit: "emu", held: { Temperature: "K" },
    });
    expect(data.time).toEqual(h);
    expect(data.labels).toEqual(["Moment · Temperature = 2.00 K", "Moment · Temperature = 4.00 K"]);
    expect(data.values.map((row) => row.map((v) => (Number.isNaN(v) ? null : v)))).toEqual([
      [10, null], [11, null], [12, null], [null, 20], [null, 21], [null, 22],
    ]);
    expect(data.metadata).toMatchObject({ x_column_name: "Magnetic Field", x_column_unit: "Oe" });
  });
});
