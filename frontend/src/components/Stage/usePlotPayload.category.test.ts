// P6 through the hook both the Stage and a duplicated (background) window call: a picked Category on X, a text column on the left Y,
// the label-column sheet reference, and a plot nobody touched. The window passes `view.xFmt.category` / `view.yFmt.category` as
// `xCategory` / `yCategory` (components/windows/BackgroundPlotWindow.tsx), so one hook test covers both callers.

import { renderHook, waitFor } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";

import type { Dataset } from "../../lib/types";
import { usePlotPayload, type PlotPayloadParams } from "./usePlotPayload";

const fetchPlotMock = vi.fn();
vi.mock("../../lib/plotdata", async (importOriginal) => ({
  ...(await importOriginal<typeof import("../../lib/plotdata")>()),
  fetchPlot: (...args: unknown[]) => fetchPlotMock(...args),
}));

const ds: Dataset = {
  id: "d1",
  name: "cat",
  data: {
    time: [1, 2, 3, 4],
    values: [[10, 5, 0], [20, 1, 1], [30, 3, 0], [40, 5, 1]],
    labels: ["Val", "Size", "Word"],
    units: ["", "", ""],
    metadata: {},
    cat_levels: { 2: ["b", "a"] },
    level_order: { 2: [1, 0] },
  },
};
const STYLES: PlotPayloadParams["seriesStyles"] = {};
const NONE: PlotPayloadParams["hiddenChannels"] = [];
const LABELS: PlotPayloadParams["seriesLabels"] = {};

const params = (o: Partial<PlotPayloadParams> = {}): PlotPayloadParams => ({
  active: ds, yScale: "linear", xScale: "linear", xKey: 1, yKeys: [0], groupKey: null, y2Keys: null, seriesOrder: null,
  seriesStyles: STYLES, seriesLabels: LABELS, errKeys: {}, hiddenChannels: NONE, waterfall: 0, excludedDisplay: "hide",
  fitOverlay: null, baselineOverlay: null, peakOverlay: null, derivOverlay: null, selection: null, xLim: null, ...o,
});

beforeEach(async () => {
  fetchPlotMock.mockReset();
  const actual = await vi.importActual<typeof import("../../lib/plotdata")>("../../lib/plotdata");
  fetchPlotMock.mockImplementation(async (d: Parameters<typeof actual.buildColumns>[0], _a: boolean, _b: boolean, yKeys: number[] | null, y2: number[] | null, xKey: number | null) => actual.buildColumns(d, y2, xKey, yKeys));
});

describe("usePlotPayload: category axes", () => {
  it("a numeric X picked as Category: its distinct values become positions, named by their text", async () => {
    const { result } = renderHook((p: PlotPayloadParams) => usePlotPayload(p), { initialProps: params({ xCategory: true }) });
    await waitFor(() => expect(result.current.displayPayload?.xCategories).toBeDefined());
    expect(result.current.displayPayload!.xCategories).toEqual(["1", "3", "5"]);
    expect((result.current.displayPayload!.data as unknown as number[][])[0]).toEqual([2, 0, 1, 2]);
  });

  it("a text column on the left Y is a category axis in the column's level order; a plain plot has none", async () => {
    const { result, rerender } = renderHook((p: PlotPayloadParams) => usePlotPayload(p), { initialProps: params({ yKeys: [2] }) });
    await waitFor(() => expect(result.current.displayPayload?.yCategories).toBeDefined());
    expect(result.current.displayPayload!.yCategories).toEqual(["a", "b"]);
    expect((result.current.displayPayload!.data as unknown as number[][])[1]).toEqual([1, 0, 1, 0]);
    rerender(params({ yKeys: [0] }));
    await waitFor(() => expect(result.current.displayPayload?.yCategories).toBeUndefined());
    expect(result.current.displayPayload?.xCategories).toBeUndefined();
  });

  it("the payload carries the sheet and the columns the axes show, for tick labels from a column", async () => {
    const { result } = renderHook((p: PlotPayloadParams) => usePlotPayload(p), { initialProps: params() });
    await waitFor(() => expect(result.current.displayPayload?.labelSrc).toBeDefined());
    expect(result.current.displayPayload!.labelSrc).toMatchObject({ x: 1, y: 0 });
    expect(result.current.displayPayload!.labelSrc!.data).toBe(ds.data);
  });
});
