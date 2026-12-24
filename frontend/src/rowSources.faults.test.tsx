// Readers that took the rows of the sheet as they are and so counted rows that are not measurements: excluded rows, rows the Data
// Filter drops, and rows only filled between a SIMS element's own depths. The guard (measuredReadersGuard.test.ts) could not see
// them: it lists the callers of the analysis view, and these never called it. Expected numbers are written out by hand.

import { act, render, renderHook, waitFor } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";

import StatsCard from "./components/Inspector/StatsCard";
import { buildGroupSummary } from "./components/Stage/statGroupSummary";
import { levelAxes } from "./components/Stage/statStageLevels";
import { useMapColumnPicks } from "./components/Stage/useMapColumnPicks";
import { useStatRows } from "./components/Stage/useStatRows";
import { useCombineScans } from "./components/workshops/combinescans/useCombineScans";
import DoeActive from "./components/workshops/doe/DoeActive";
import { usePawley } from "./components/workshops/reductions/usePawley";
import { useWaterfall } from "./components/workshops/waterfall/useWaterfall";
import { combineScans } from "./lib/api/combineScans";
import { doeEffects } from "./lib/api/doe";
import { statsDescriptive } from "./lib/api/statsDescriptive";
import { designData } from "./lib/doeTestData";
import { saveBlob } from "./lib/download";
import { hysteresisTrendCandidates } from "./lib/hysteresisTrend";
import { analysisData } from "./lib/rowstate";
import type { DataStruct, Dataset } from "./lib/types";
import { useApp } from "./store/useApp";
import { NX, NY, sims } from "./test/simsFixture";

vi.mock("./lib/api/statsDescriptive", () => ({ statsDescriptive: vi.fn(() => Promise.resolve({ N: 1, mean: 1, std: 1, min: 1, max: 1, median: 1 })) }));
vi.mock("./lib/api/doe", async (orig) => ({ ...(await orig<typeof import("./lib/api/doe")>()), doeEffects: vi.fn(() => new Promise(() => {})) }));
vi.mock("./lib/api/combineScans", () => ({ combineScans: vi.fn(() => new Promise(() => {})) }));
vi.mock("./lib/download", () => ({ saveBlob: vi.fn() }));

const sheet = (extra: Partial<Dataset> = {}, metadata: Record<string, unknown> = {}): Dataset => ({
  id: "s", name: "scan.xy", ...extra,
  data: { time: [1, 2, 3, 4], values: [[10], [20], [9999], [40]], labels: ["I"], units: ["counts"], metadata },
});
const open = (...datasets: Dataset[]) => useApp.setState({ datasets, activeId: datasets[0].id, selectedIds: datasets.map((d) => d.id), analysisResults: [] });

beforeEach(() => vi.clearAllMocks());

describe("Channel statistics (Inspector)", () => {
  const sent = async (ds: Dataset) => {
    render(<StatsCard active={ds} />);
    await waitFor(() => expect(vi.mocked(statsDescriptive).mock.calls.length).toBe(1));
    return vi.mocked(statsDescriptive).mock.calls[0][0];
  };
  it("leaves out an excluded row and a row the filter drops", async () => {
    expect(await sent(sheet({ excludedRows: [2], filter: [{ col: 0, kind: "range", min: 15 }] }))).toEqual([20, 40]);
  });
  it("reads N's seven measured values, not the twelve cells with a number", async () => {
    expect(await sent(sims())).toEqual(NY);
  });
});

describe("Design effects", () => {
  it("does not read the response of an excluded run", async () => {
    const data = designData();
    const col = data.labels.indexOf((data.metadata.doe as { response_label: string }).response_label);
    const twice = [...data.values, ...data.values]; // two replicates: eight runs, seven left
    const full: DataStruct = { ...data, time: twice.map((_, i) => i + 1), values: twice.map((r, i) => r.map((v, c) => (c === col ? i + 1 : v))) };
    open({ id: "d", name: "design", data: full, excludedRows: [0] });
    render(<DoeActive />);
    await waitFor(() => expect(vi.mocked(doeEffects).mock.calls.length).toBe(1));
    expect(vi.mocked(doeEffects).mock.calls[0][0].response).toEqual(full.values.map((r) => r[col]).slice(1));
  });
});

describe("Waterfall data export", () => {
  it("stacks and exports the analysis rows, and takes the spacing from them", async () => {
    open(sheet({ excludedRows: [2] }));
    const { result } = renderHook(() => useWaterfall());
    expect(result.current.series[0].y).toEqual([10, 20, 40]);
    expect(result.current.spacing).toBeCloseTo(0.8 * 30, 12); // range 10..40, not 10..9999
    await act(() => result.current.exportCSV(false));
    const text = await (vi.mocked(saveBlob).mock.calls[0][0] as Blob).text();
    expect(text).not.toContain("9999");
  });
  it("draws a SIMS element through its measured points only", () => {
    open(sims());
    const { result } = renderHook(() => useWaterfall());
    expect(result.current.series[0].x).toEqual(NX);
    expect(result.current.series[0].y).toEqual(NY);
  });
});

describe("Combine scans", () => {
  it("previews the rows it saves: an excluded point is in neither, and the count times stay with their points", async () => {
    open(sheet({ excludedRows: [2] }, { counting_times: [1, 2, 5, 10], attenuation_factors: [1, 1, 50, 100], x_column_name: "2Theta", x_column_unit: "deg" }));
    renderHook(() => useCombineScans());
    await waitFor(() => expect(vi.mocked(combineScans).mock.calls.length).toBe(1), { timeout: 3000 });
    const scan = vi.mocked(combineScans).mock.calls[0][0].scans[0];
    expect(scan.y).toEqual([10, 20, 40]);
    expect(scan.exposure).toEqual([1, 2, 10]);
    expect(scan.attenuation).toEqual([1, 1, 100]);
  });

  const added = (y: number): Dataset => {
    const base = sheet({}, {});
    const data = { ...base.data, time: [...base.data.time, 9], values: [...base.data.values, base.data.values[0].map(() => y)] };
    const none = undefined as unknown as number;
    data.metadata = { counting_times: [1, 2, 5, 10, none], attenuation_factors: [1, 1, 50, 100, none], x_column_name: "2Theta", x_column_unit: "deg" };
    return { ...base, data };
  };
  it("keeps the count times when an empty row was added", async () => {
    open(added(Number.NaN));
    renderHook(() => useCombineScans());
    await waitFor(() => expect(vi.mocked(combineScans).mock.calls.length).toBe(1), { timeout: 3000 });
    const scan = vi.mocked(combineScans).mock.calls[0][0].scans[0];
    expect(scan.exposure).toEqual([1, 2, 5, 10]);
    expect(scan.attenuation).toEqual([1, 1, 50, 100]);
  });
  it("says so when an added point holds a value but has no count time", async () => {
    open(added(7));
    const { result } = renderHook(() => useCombineScans());
    await waitFor(() => expect(JSON.stringify(result.current)).toMatch(/has no count time/), { timeout: 3000 });
    expect(combineScans).not.toHaveBeenCalled();
  });
});

describe("Contour from scattered points", () => {
  const xyz = (metadata: Record<string, unknown>): Dataset => ({
    id: "m", name: "xyz", excludedRows: [1],
    data: { time: [0, 1, 2], values: [[0, 1], [1, 999], [2, 3]], labels: ["Y", "Z"], units: ["", ""], metadata },
  });
  it("does not grid an excluded point", () => {
    const { result } = renderHook((d: Dataset) => useMapColumnPicks(d), { initialProps: xyz({ scatteredXYZ: true }) });
    expect(result.current.mapActive!.data.values).toEqual([[0, 0, 1], [2, 2, 3]]);
  });
  it("leaves a measured 2-D map whole (its cuts index the grid)", () => {
    const { result } = renderHook((d: Dataset) => useMapColumnPicks(d), { initialProps: xyz({ is2D: true }) });
    expect(result.current.mapActive!.data.values).toHaveLength(3);
  });
});

describe("Box, violin, strip and bar plots: n and the group table", () => {
  const axesOf = (ds: Dataset, rowRange: { from: number; to: number } | null) => {
    const { result } = renderHook(() => useStatRows(ds, rowRange));
    return levelAxes({ active: ds, data: result.current.data, window: result.current.window, mode: "box", groupCol: null, group2Col: null, valueCol: 0, plotted: [0], barValueChannels: [0], facetCol: null, slices: null })!;
  };
  it("counts N's seven measured values, and its mean is over those", () => {
    const axes = axesOf(sims(), null);
    expect(axes.flat.slots[0].n).toBe(7);
    const row = buildGroupSummary(sims(), axes).rows[0];
    expect(row.stats[0].mean / 1e18).toBeCloseTo(21.7 / 7, 12); // .2 + 1 + 6 + 9 + 4 + 1 + .5
  });
  it("counts only the rows of the plot's row window", () => {
    const axes = axesOf(sheet({ excludedRows: [0] }), { from: 0, to: 1 });
    expect(axes.flat.slots[0]).toMatchObject({ n: 1, excluded: 1 });
  });
  it("an ordinary sheet counts as before", () => {
    const ds = sheet({ excludedRows: [2] });
    expect(analysisData(ds)!.time).toEqual([1, 2, 4]);
    expect(axesOf(ds, null).flat.slots[0]).toMatchObject({ n: 3, excluded: 1 });
  });
});

describe("Pawley refinement", () => {
  it("counts the points and takes the scan range from the rows it fits", () => {
    const n = 6;
    const ds: Dataset = {
      id: "p", name: "scan.xy", excludedRows: [5],
      data: { time: [20, 21, 22, 23, 24, 500], values: Array.from({ length: n }, (_, i) => [i + 1]), labels: ["I"], units: ["counts"], metadata: { x_column_name: "2Theta", x_column_unit: "deg" } },
    };
    open(ds);
    const { result } = renderHook(() => usePawley());
    expect(result.current.blockedReason ?? "").not.toMatch(/500|180/); // the excluded point is past any 2theta
  });
});

describe("Hysteresis trend", () => {
  it("averages a companion column over the analysis rows", () => {
    const ds: Dataset = {
      id: "h", name: "loop", excludedRows: [2],
      data: { time: [1, 2, 3, 4], values: [[5], [5], [300], [5]], labels: ["Temperature"], units: ["K"], metadata: {} },
    };
    expect(hysteresisTrendCandidates([ds]).map((c) => c.values)).toEqual([{ h: 5 }]);
  });
});
