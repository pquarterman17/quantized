// The live canvas end to end: a polarized sheet with two fields. The Y step and the X step lift a MEASUREMENT, never one of its cross
// sections (lib/measurementSlots.ts). `fetchPlot` is mocked at the network boundary, as in usePlotPayload.waterfallX.test.ts.
import { renderHook, waitFor } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";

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

const DATASET: Dataset = {
  id: "pnr",
  name: "pnr.dat",
  data: {
    time: [0.1, 0.2, 0.3],
    values: [[1, 0.9, 0.5, 0.4], [0.8, 0.7, 0.4, 0.3], [0.6, 0.5, 0.3, 0.2]],
    labels: ["1 T R++", "1 T R--", "5 T R++", "5 T R--"],
    units: ["", "", "", ""],
    metadata: {},
  },
};

function params(o: Partial<PlotPayloadParams> = {}): PlotPayloadParams {
  return {
    active: DATASET, yScale: "linear", xScale: "linear", xKey: null, yKeys: [0, 1, 2, 3], groupKey: null,
    y2Keys: null, seriesOrder: null, seriesStyles: {}, seriesLabels: {}, errKeys: {},
    hiddenChannels: [], waterfall: 0, excludedDisplay: "hide", fitOverlay: null, baselineOverlay: null,
    peakOverlay: null, derivOverlay: null, selection: null, xLim: null, ...o,
  };
}

describe("usePlotPayload — cross sections of one measurement", () => {
  it("the Y step lifts the second field once, for both of its cross sections", async () => {
    const { result } = renderHook(() => usePlotPayload(params({ waterfall: 0.5 })));
    await waitFor(() => expect(result.current.displayPayload?.yShift).toBeDefined());
    const [, s1, s2, s3, s4] = result.current.displayPayload!.yShift!;
    expect([s1, s2]).toEqual([0, 0]);
    expect(s3).toBeGreaterThan(0);
    expect(s4).toBe(s3);
  });

  it("the X step moves the second field's two curves into one block", async () => {
    const { result } = renderHook(() => usePlotPayload(params({ waterfallDx: 0.5 })));
    await waitFor(() => expect(result.current.displayPayload?.blockRows).toBe(3));
    const cols = result.current.displayPayload!.data as unknown as (number | null)[][];
    const block = (c: number) => Math.floor(cols[c].findIndex((v) => v != null) / 3);
    expect([1, 2, 3, 4].map(block)).toEqual([0, 0, 1, 1]);
  });
});
