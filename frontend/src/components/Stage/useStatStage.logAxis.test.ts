// A log value axis on the REAL stage hook: the values at or below zero are left out before anything is
// estimated, the estimate is asked for in log space, the footnote counts them, and the export carries the
// same left-out data, the same scale and the same footnote.

import { act, renderHook, waitFor } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";

import { statsCdf, statsHistogram, statsViolin } from "../../lib/api";
import { exportStatplotFigure } from "../../lib/api/figures";
import type { StatPicks } from "../../lib/plotviewSanitize";
import type { StatAxisFields } from "../../lib/statAxisView";
import type { Dataset } from "../../lib/types";
import { useStatStage, type UseStatStageParams } from "./useStatStage";

vi.mock("../../lib/api", async (importOriginal) => ({
  ...(await importOriginal<typeof import("../../lib/api")>()),
  statsCdf: vi.fn(),
  statsHistogram: vi.fn(),
  statsViolin: vi.fn(),
  statsBox: vi.fn().mockRejectedValue(new Error("offline")),
}));
vi.mock("../../lib/api/figures", async (importOriginal) => ({
  ...(await importOriginal<typeof import("../../lib/api/figures")>()),
  exportStatplotFigure: vi.fn(),
}));

const DS: Dataset = {
  id: "d1",
  name: "d",
  data: {
    time: [0, 1, 2, 3, 4, 5, 6],
    values: [[1], [0], [3], [-2], [9], [27], [0]],
    labels: ["y"],
    units: [""],
    metadata: {},
  },
};
const FIELDS: StatAxisFields = {
  xLim: null, yLim: null, xScale: "linear", yScale: "linear", xStep: null, yStep: null, xFmt: { mode: "auto", digits: 2 }, yFmt: { mode: "auto", digits: 2 },
  xReversed: false, xAxisLabel: "", yAxisLabel: "", axisLabelStyles: {}, showAxisBox: true,
};
const FINITE = [1, 3, 9, 27];
const NOTE = (n: number, what: string) => `Log axis: ${n} values are at or below zero and not drawn (left out of the ${what}).`;

function hook(mode: "cdf" | "violin" | "histogram", axes: StatAxisFields | undefined) {
  const picks: StatPicks = { mode, cols: { group: null, group2: null, value: [0, "y"], facet: null, color: null } as StatPicks["cols"] };
  const p: UseStatStageParams = { active: DS, yKeys: [0], xKey: null, seriesOrder: null, seed: null, onSeedConsumed: vi.fn(), picks, ...(axes ? { axes } : {}) };
  return renderHook(() => useStatStage(p));
}

beforeEach(() => {
  vi.mocked(statsCdf).mockReset().mockResolvedValue({ y: "proportion", domain: [0.5, 40], y_max: 1, alpha: 0.05, fit: null, series: [{ n: 4, x: FINITE, y: [0.25, 0.5, 0.75, 1] }] });
  vi.mocked(statsViolin).mockReset().mockResolvedValue({ x: [1, 27], density: [1, 1], bandwidth: 1, quartiles: [2, 5, 15], n: 4 });
  vi.mocked(statsHistogram).mockReset().mockResolvedValue({ edges: [1, 3, 9, 27], counts: [1, 1, 2], n: 4 } as never);
  vi.mocked(exportStatplotFigure).mockReset().mockResolvedValue(undefined);
});

describe("a CDF on a log X axis", () => {
  it("asks for the finite values above zero in log space, and says what it left out", async () => {
    const { result } = hook("cdf", { ...FIELDS, xScale: "log" });
    await waitFor(() => expect(result.current.draw?.mode).toBe("cdf"));
    expect(vi.mocked(statsCdf).mock.calls.at(-1)).toEqual([[FINITE], "proportion", false, null, true]);
    expect(result.current.errorNote).toBe(NOTE(3, "curve"));
  });
  it("exports the same left-out data, the same scale and the same footnote", async () => {
    const { result } = hook("cdf", { ...FIELDS, xScale: "log" });
    await waitFor(() => expect(result.current.draw?.mode).toBe("cdf"));
    await act(async () => {
      await result.current.exportFigure("svg");
    });
    const spec = vi.mocked(exportStatplotFigure).mock.calls[0][0];
    expect(spec.data).toEqual([FINITE]);
    expect(spec.error_note).toBe(NOTE(3, "curve"));
    expect((spec as unknown as { stat_axes: { x: { scale: string } } }).stat_axes.x.scale).toBe("log");
  });
  it("a linear axis keeps every value, asks nothing about a log and has no footnote", async () => {
    const { result } = hook("cdf", { ...FIELDS });
    await waitFor(() => expect(result.current.draw?.mode).toBe("cdf"));
    expect(vi.mocked(statsCdf).mock.calls.at(-1)![0][0]).toEqual([1, 0, 3, -2, 9, 27, 0]);
    expect(vi.mocked(statsCdf).mock.calls.at(-1)).toHaveLength(4);
    expect(result.current.errorNote).toBeNull();
  });
});

describe("a violin on a log Y axis", () => {
  it("estimates the density in log space on the values above zero", async () => {
    const { result } = hook("violin", { ...FIELDS, yScale: "log" });
    await waitFor(() => expect(result.current.draw?.mode).toBe("violin"));
    expect(vi.mocked(statsViolin).mock.calls.at(-1)).toEqual([FINITE, "scott", 128, 0, true]);
    expect(result.current.errorNote).toBe(NOTE(3, "density estimate"));
  });
});

describe("a histogram on a log X axis", () => {
  it("bins the values above zero on log-spaced edges (the request says so)", async () => {
    const { result } = hook("histogram", { ...FIELDS, xScale: "log" });
    await waitFor(() => expect(result.current.draw?.mode).toBe("histogram"));
    expect(vi.mocked(statsHistogram).mock.calls.at(-1)).toEqual([FINITE, "fd", null, true]);
    expect(result.current.errorNote).toBe(NOTE(3, "bins"));
  });
  it("only the value axis counts: a log scale on the count axis changes nothing", async () => {
    const { result } = hook("histogram", { ...FIELDS, yScale: "log" });
    await waitFor(() => expect(result.current.draw?.mode).toBe("histogram"));
    expect(vi.mocked(statsHistogram).mock.calls.at(-1)).toHaveLength(3);
    expect(result.current.errorNote).toBeNull();
  });
});
