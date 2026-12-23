// The slots load lazily: from the very first render, no payload carries a stagger by curve (it is held un-staggered until they land).
// (A file of its own: the lazy module is cached per test file, so the first render here really is the first.) Before that, the canvas end to end: a polarized sheet with two fields. The Y step and the X step lift a MEASUREMENT, never one of its cross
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

describe("usePlotPayload — the slots are lazy, and the stagger never jumps", () => {
  it("every payload ever shown is either un-staggered or staggered by measurement", async () => {
    const seen: (number[] | undefined)[] = [];
    const { result } = renderHook(() => {
      const r = usePlotPayload(params({ waterfall: 0.5 }));
      seen.push(r.displayPayload?.yShift);
      return r;
    });
    await waitFor(() => expect(result.current.displayPayload?.yShift).toBeDefined());
    for (const shift of seen.filter((v): v is number[] => v !== undefined)) {
      expect(shift[2]).toBe(0); // -- of the first field never lifts
      expect(shift[4]).toBe(shift[3]);
    }
  });
});
