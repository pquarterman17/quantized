// The region statistics, ∫ and FWHM tools compute their numbers from the drawn
// points, so they must never read a server-decimated (min/max-bucket) payload:
// N, mean, SD and area of the envelope are not those of the data.

import { renderHook, waitFor } from "@testing-library/react";
import { beforeAll, beforeEach, describe, expect, it, vi } from "vitest";

import { loadToolPlugins } from "../../lib/axisExtrasHook";
import type { PlotPayload } from "../../lib/plotdata";
import type { Dataset } from "../../lib/types";
import { buildOpts, type PlotTool } from "../../lib/uplotOpts";
import { usePlotPayload, type PlotPayloadParams } from "./usePlotPayload";

const fetchPlotMock = vi.fn();
vi.mock("../../lib/plotdata", async (importOriginal) => ({
  ...(await importOriginal<typeof import("../../lib/plotdata")>()),
  fetchPlot: (...args: unknown[]) => fetchPlotMock(...args),
}));

const BIG: Dataset = {
  id: "d1",
  name: "ds",
  data: {
    time: Array.from({ length: 20_000 }, (_, i) => i),
    values: Array.from({ length: 20_000 }, (_, i) => [i % 7]),
    labels: ["A"],
    units: [""],
    metadata: {},
  },
};

const PAYLOAD: PlotPayload = { data: [[0, 1, 2], [1, 2, 3]] as PlotPayload["data"], series: [{ label: "A", unit: "" }], xLabel: "x", xUnit: "" };

function params(tool: PlotTool): PlotPayloadParams {
  return {
    active: BIG, yScale: "linear", xScale: "linear", xKey: null, yKeys: null, groupKey: null,
    y2Keys: null, seriesOrder: null, seriesStyles: {}, seriesLabels: {}, errKeys: {},
    hiddenChannels: [], waterfall: 0, excludedDisplay: "hide", fitOverlay: null,
    baselineOverlay: null, peakOverlay: null, derivOverlay: null, selection: null, xLim: null, tool,
  };
}

/** The 7th positional arg of `fetchPlot` is `decimateWidth` (null = full-res). */
const widthOf = (call: number) => (fetchPlotMock.mock.calls[call] as unknown[])[6];

beforeAll(() => loadToolPlugins());
beforeEach(() => {
  fetchPlotMock.mockReset();
  // the answer names the width it was asked for, so a test waits on the drawn state
  fetchPlotMock.mockImplementation((...args: unknown[]) => Promise.resolve({ ...PAYLOAD, xLabel: args[6] == null ? "rows" : "envelope" }));
});

describe("tools that compute from the drawn points keep every row", () => {
  it.each(["stats", "integ", "fwhm"] as const)("%s asks for full resolution, and zoom asks for the envelope again", async (tool) => {
    const { result, rerender } = renderHook((p: PlotPayloadParams) => usePlotPayload(p), { initialProps: params("zoom") });
    const drawn = (what: string) => waitFor(() => expect(result.current.displayPayload?.xLabel).toBe(what));
    await drawn("envelope");
    rerender(params(tool));
    await drawn("rows");
    expect(widthOf(1)).toBeNull();
    rerender(params("zoom"));
    await drawn("envelope");
    expect(widthOf(2)).not.toBeNull();
  });

  it("installs no region tool on a payload that is still decimated", () => {
    const count = (tool: PlotTool, decimated: boolean): number =>
      buildOpts({ ...PAYLOAD, decimated }, {
        width: 400, height: 300, yScale: "linear", xScale: "linear", tool,
        onStats: () => {}, onIntegrate: () => {}, onFwhm: () => {},
      } as unknown as Parameters<typeof buildOpts>[1]).plugins!.filter((p) => p.hooks.ready).length;
    for (const tool of ["stats", "integ", "fwhm"] as const) {
      expect(count(tool, true)).toBe(count(tool, false) - 1);
    }
  });
});
