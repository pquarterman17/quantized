import { describe, expect, it } from "vitest";

import { bridgeUnmeasured, measuredRows, sparseChannels } from "./measuredRows";
import type { PlotPayload } from "./plotdata";
import type { DataStruct } from "./types";

// B measured at 0,1,2,3 and O at 0.5,1.5,2.5,3.5: the sheet holds all eight depths.
const time = [0, 0.5, 1, 1.5, 2, 2.5, 3, 3.5];
const data: DataStruct = {
  time,
  values: time.map((t) => [1e18 + t, 5e20 + t]),
  labels: ["B", "O"],
  units: ["atoms/cc", "atoms/cc"],
  metadata: { sims_own_depths: { B: [0, 1, 2, 3], O: [0.5, 1.5, 2.5, 3.5] } },
};
const payload = (): PlotPayload =>
  ({ data: [time, data.values.map((r) => r[0]), data.values.map((r) => r[1])], series: [{ label: "B" }, { label: "O" }], xLabel: "Depth", xUnit: "nm" }) as unknown as PlotPayload;

describe("measured rows", () => {
  it("matches each element to its own depths", () => {
    const m = measuredRows(data)!;
    expect([...m.get(0)!]).toEqual([1, 0, 1, 0, 1, 0, 1, 0]);
    expect([...m.get(1)!]).toEqual([0, 1, 0, 1, 0, 1, 0, 1]);
  });

  it("leaves a sheet with no record, or a stale one, alone", () => {
    expect(measuredRows({ ...data, metadata: {} })).toBeNull();
    expect(measuredRows({ ...data, time: time.map((t) => t + 100), metadata: data.metadata })).toBeNull();
    const p = payload();
    expect(bridgeUnmeasured(p, [0, 1], { ...data, metadata: {} })).toBe(p);
  });

  it("makes filler rows undefined so the line joins the measured points", () => {
    const out = bridgeUnmeasured(payload(), [0, 1], data).data as (number | null | undefined)[][];
    expect(out[1].map((v) => v !== undefined)).toEqual([true, false, true, false, true, false, true, false]);
    expect(out[2].map((v) => v !== undefined)).toEqual([false, true, false, true, false, true, false, true]);
    expect(out[1][0]).toBe(1e18);
  });

  it("keeps a genuinely missing cell a gap (null)", () => {
    const p = payload();
    (p.data[1] as (number | null)[])[2] = null;
    expect((bridgeUnmeasured(p, [0, 1], data).data[1] as (number | null | undefined)[])[2]).toBeNull();
  });

  it("maps a reduced payload back through rowIds", () => {
    const p = { ...payload(), data: [[0, 0.5, 1], [1, 2, 3], [4, 5, 6]], rowIds: [0, 1, 2] } as unknown as PlotPayload;
    expect((bridgeUnmeasured(p, [0, 1], data).data[1] as (number | null | undefined)[]).map((v) => v !== undefined)).toEqual([true, false, true]);
  });

  it("names the elements with few measured points", () => {
    expect(sparseChannels(data)).toEqual([0, 1]);
    expect(sparseChannels({ ...data, metadata: {} })).toEqual([]);
  });
});
