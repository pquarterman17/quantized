// F-255 histogram series through the REAL hook (`usePlotPayload`): the payload and style list the stage gives
// uPlot, once the marks chunk has landed. `fetchPlot` delegates to the offline `buildColumns`, as the sibling tests do.
import { renderHook, waitFor } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";

import { loadMarks } from "../../lib/marksLoader";
import type { Dataset } from "../../lib/types";
import { usePlotPayload, type PlotPayloadParams } from "./usePlotPayload";

vi.mock("../../lib/plotdata", async (importOriginal) => {
  const actual = await importOriginal<typeof import("../../lib/plotdata")>();
  return {
    ...actual,
    fetchPlot: async (
      ds: Parameters<typeof actual.buildColumns>[0],
      _a: boolean,
      _b: boolean,
      yKeys: number[] | null,
      y2Keys: number[] | null,
      xKey: number | null,
    ) => actual.buildColumns(ds, y2Keys, xKey, yKeys),
  };
});

const ds: Dataset = {
  id: "h1",
  name: "hist",
  data: {
    time: [0, 1, 2, 3],
    values: [[-30, 0], [10, 0], [50, 50], [80, 0]],
    labels: ["A", "B"],
    units: ["", ""],
    metadata: {},
  },
};
const bins = { begin: -30, end: 80, width: 20, closed: "left" as const, lastBin: "full" as const };
const params = (seriesStyles: PlotPayloadParams["seriesStyles"]): PlotPayloadParams => ({
  active: ds, yScale: "linear", xScale: "linear", xKey: null, yKeys: null, groupKey: null, y2Keys: null, seriesOrder: null,
  seriesStyles, seriesLabels: {}, errKeys: {}, hiddenChannels: [], waterfall: 0, excludedDisplay: "hide",
  fitOverlay: null, baselineOverlay: null, peakOverlay: null, derivOverlay: null, selection: null, xLim: null,
});

describe("usePlotPayload with histogram series", () => {
  it("bins each plotted column on the shared edges and styles the series as bars", async () => {
    await loadMarks();
    const { result } = renderHook((p: PlotPayloadParams) => usePlotPayload(p), {
      initialProps: params({ 0: { hist: bins }, 1: { hist: { ...bins, closed: "right" } } }),
    });
    await waitFor(() => expect(result.current.displayPayload?.data[0].length).toBe(7));
    const data = result.current.displayPayload!.data;
    expect(data[0]).toEqual([-30, -10, 10, 30, 50, 70, 90]);
    expect(data[1]).toEqual([1, 0, 1, 0, 1, 1, 0]); // A: -30 | 10 | 50 | 80, left-closed
    expect(data[2]).toEqual([0, 3, 0, 1, 0, 0, 0]); // B: 0 0 0 | 50, right-closed
    expect(result.current.styleList?.map((s) => s?.bars)).toEqual([true, true]);
  });
});
