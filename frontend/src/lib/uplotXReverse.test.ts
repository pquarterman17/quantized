// An x axis Origin draws right to left (its reverse switch, or a stored from > to) reaches the
// canvas as a DESCENDING xLim: ascending range, `dir: -1`, |step| ticks (ledger F-340; the Y twin is R-38).
import { describe, expect, it, vi } from "vitest";
import type uPlot from "uplot";

import type { PlotPayload } from "./plotdata";
import { buildOpts } from "./uplotOpts";
import { fixedXScale, isFixedXRange } from "./uplotXRange";

const payload: PlotPayload = { data: [[0, 1, 2], [10, 20, 30]], series: [{ label: "M", unit: "emu" }], xLabel: "Field", xUnit: "Oe" };
const base = { width: 600, height: 400, xScale: "linear" as const, onReadout: vi.fn() };
const call = (range: unknown) => (range as uPlot.Range.Function)(undefined as never, null as never, null as never, "x");

describe("fixedXScale", () => {
  it("hands uPlot an ascending range and flips the direction for a descending pair", () => {
    const s = fixedXScale([110, -10], false);
    expect(s.dir).toBe(-1);
    expect(isFixedXRange(s.range)).toBe(true);
    expect(call(s.range)).toEqual([-10, 110]);
  });

  it("leaves an ascending pair as it was", () => {
    const s = fixedXScale([-10, 110], false);
    expect(s.dir).toBe(1);
    expect(call(s.range)).toEqual([-10, 110]);
  });

  it("composes with the Reverse X view flag like the export: never a double flip", () => {
    expect(fixedXScale([-10, 110], true).dir).toBe(-1);
    expect(fixedXScale([110, -10], true).dir).toBe(-1);
  });
});

describe("buildOpts with a descending xLim", () => {
  it("draws a descending x limit right to left, with the step's magnitude for ticks", () => {
    const opts = buildOpts(payload, { ...base, yScale: "linear", tool: "zoom", xLim: [110, -10], xStep: -20 });
    expect(opts.scales?.x?.dir).toBe(-1);
    expect(call(opts.scales?.x?.range)).toEqual([-10, 110]);
    const splits = opts.axes?.[0].splits as (u: uPlot, i: number, min: number, max: number) => number[];
    expect(splits(null as unknown as uPlot, 0, -10, 110)).toEqual([0, 20, 40, 60, 80, 100]);
  });

  it("an ascending xLim and an autoscaled x keep the direction they had", () => {
    expect(buildOpts(payload, { ...base, yScale: "linear", tool: "zoom", xLim: [-10, 110] }).scales?.x?.dir).toBe(1);
    expect(buildOpts(payload, { ...base, yScale: "linear", tool: "zoom" }).scales?.x?.dir).toBe(1);
    expect(buildOpts(payload, { ...base, yScale: "linear", tool: "zoom", xReversed: true }).scales?.x?.dir).toBe(-1);
  });
});

describe("buildOpts with a reciprocal y", () => {
  it("autoscales by the data's ratio, never down to 0 where the axis has no ticks", () => {
    const opts = buildOpts(payload, { ...base, yScale: "reciprocal", tool: "zoom" });
    const [lo, hi] = call(opts.scales?.y?.range) as [number, number];
    expect(lo).toBeGreaterThan(0);
    expect(hi).toBeGreaterThan(lo);
  });
});
