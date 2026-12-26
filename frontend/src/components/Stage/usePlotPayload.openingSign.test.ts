// A graph whose rows take seconds to arrive must not look finished: until its first rows land the frame still holds the
// PREVIOUS graph's rows in the new axes (RSOS_SC_dis, 539,299 rows: an empty frame and one legend row for 4 s), so the Stage's
// opening sign covers it. The sign used to end as soon as any new canvas stood on the Stage.
import { renderHook, waitFor } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";

import type { PlotPayload } from "../../lib/plotdata";
import type { Dataset } from "../../lib/types";
import { OPENING_PAGE_OP, usePendingOps } from "../../store/pendingOps";
import { usePlotPayload, type PlotPayloadParams } from "./usePlotPayload";

const waiting: ((p: PlotPayload) => void)[] = [];
vi.mock("../../lib/plotdata", async (importOriginal) => ({
  ...(await importOriginal<typeof import("../../lib/plotdata")>()),
  fetchPlot: () => new Promise<PlotPayload>((r) => waiting.push(r)),
}));
const ds = (id: string): Dataset => ({ id, name: id, data: { time: [0, 1], values: [[1], [2]], labels: ["A"], units: [""], metadata: {} } });
const params = (active: Dataset, o: Partial<PlotPayloadParams> = {}): PlotPayloadParams => ({
  active, yScale: "linear", xScale: "linear", xKey: null, yKeys: null, groupKey: null, y2Keys: null, seriesOrder: null, seriesStyles: {}, seriesLabels: {},
  errKeys: {}, hiddenChannels: [], waterfall: 0, excludedDisplay: "hide", fitOverlay: null, baselineOverlay: null, peakOverlay: null, derivOverlay: null,
  selection: null, xLim: null, ...o,
});
const ROWS = { data: [[0, 1], [1, 2]], series: [{ label: "A", unit: "" }], xLabel: "x", xUnit: "" } as unknown as PlotPayload;
const signs = () => usePendingOps.getState().ops.filter((o) => o.label === OPENING_PAGE_OP).length;

describe("the opening sign of a plot's first rows", () => {
  beforeEach(() => {
    waiting.length = 0;
    usePendingOps.setState({ ops: [] });
  });

  it("stands from the moment another graph is chosen until its own rows are there", async () => {
    const one = ds("one"), two = ds("two");
    const h = renderHook((p: PlotPayloadParams) => usePlotPayload(p), { initialProps: params(one) });
    expect(signs()).toBe(1);
    waiting.shift()!(ROWS);
    await waitFor(() => expect(signs()).toBe(0));
    h.rerender(params(two));
    expect(signs()).toBe(1);
    waiting.shift()!(ROWS);
    await waitFor(() => expect(signs()).toBe(0));
  });

  it("does not cover a graph that only fetches its own rows again, and ends when the graph is left", async () => {
    const one = ds("one"), two = ds("two");
    const h = renderHook((p: PlotPayloadParams) => usePlotPayload(p), { initialProps: params(one) });
    waiting.shift()!(ROWS);
    await waitFor(() => expect(signs()).toBe(0));
    h.rerender(params(one, { yScale: "log" }));
    expect(waiting).toHaveLength(1);
    expect(signs()).toBe(0);
    h.rerender(params(two));
    h.unmount();
    expect(signs()).toBe(0);
  });
});
