// Curves flagged `topX` on the live canvas (and a background window, which calls the same hook with the same plan): placed at their top-axis
// position, or LEFT OUT (hidden, listed in `topLeftOut`) -- never drawn at the raw X against the bottom axis. `fetchPlot` is mocked at the network
// boundary (usePlotPayload.waterfallX.test.ts's pattern).
import { renderHook, waitFor } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";

import { defaultPlotView } from "../../lib/plotview";
import { topXPlan } from "../../lib/topXCurves";
import type { Dataset } from "../../lib/types";
import { usePlotPayload, type PlotPayloadParams } from "./usePlotPayload";

vi.mock("../../lib/plotdata", async (importOriginal) => {
  const real = await importOriginal<typeof import("../../lib/plotdata")>();
  return {
    ...real,
    fetchPlot: (data: Dataset["data"], _yl: boolean, _xl: boolean, ch: number[], y2: number[] | null, xKey: number | null) =>
      Promise.resolve(real.buildColumns(data, y2, xKey, ch)),
  };
});

const DATASET: Dataset = { id: "d1", name: "t", data: { time: [10, 20, 30], values: [[1, 10], [2, 20], [3, 30]], labels: ["A", "B"], units: ["", ""], metadata: {} } };
const TOP = { kind: "linear" as const, factor: 2, shift: 10, own: true };
const plan = (over: object = {}) => topXPlan({ ...defaultPlotView(), xFmt: { mode: "auto", digits: 2, top: TOP }, ...over });

function params(o: Partial<PlotPayloadParams> = {}): PlotPayloadParams {
  return {
    active: DATASET, yScale: "linear", xScale: "linear", xKey: null, yKeys: [0, 1], groupKey: null, y2Keys: null, seriesOrder: null,
    seriesStyles: { 1: { topX: true } }, seriesLabels: {}, errKeys: {}, hiddenChannels: [], waterfall: 0, excludedDisplay: "hide",
    fitOverlay: null, baselineOverlay: null, peakOverlay: null, derivOverlay: null, selection: null, xLim: null, topPlan: plan(), ...o,
  };
}
type Out = ReturnType<typeof usePlotPayload>;
/** Waits until `check` holds: the curve stage is a lazy chunk, and how long it takes depends on the computer. */
const run = async (o: Partial<PlotPayloadParams>, check: (r: Out) => void) => {
  const { result } = renderHook(() => usePlotPayload(params(o)));
  await waitFor(() => expect(result.current.displayPayload).not.toBeNull());
  await waitFor(() => check(result.current), { timeout: 5000 });
};

describe("usePlotPayload with a curve on the top X axis", () => {
  it("places it by the shared pair; nothing is left out", async () => {
    await run({}, (r) => {
      const xs = r.displayPayload!.data[0] as unknown as number[];
      expect(xs.slice(3).map((v) => Math.round(v * 1e9) / 1e9)).toEqual([0, 5, 10]);
      expect(r.topLeftOut).toEqual([]);
      expect(r.hidden?.slice(0, 2)).toEqual([false, false]);
      expect(r.displayPayload!.xTop).toEqual([false, true]);
    });
  });

  it.each<[string, Partial<PlotPayloadParams>]>([
    ["no top axis", { topPlan: plan({ xFmt: { mode: "auto", digits: 2 } }) }],
    ["a log bottom axis", { xScale: "log", topPlan: plan({ xScale: "log" }) }],
    ["a second Y axis", { y2Keys: [0], topPlan: plan({ y2Keys: [0] }) }],
    ["a waterfall", { waterfall: 5, topPlan: plan({ waterfall: 5 }) }],
  ])("with %s the curve is hidden and listed, and its raw X is not laid out", async (_n, o) => {
    await run(o, (r) => {
      expect(r.topLeftOut).toEqual([1]);
      expect(r.hidden?.[1]).toBe(true);
    });
  });

  it("a stack plot leaves the flag alone (each curve has its own axis)", async () => {
    await run({ topPlan: plan({ stackMode: true }) }, (r) => {
      expect(r.topLeftOut).toEqual([]);
      expect(r.hidden?.[1]).toBe(false);
    });
  });
});
