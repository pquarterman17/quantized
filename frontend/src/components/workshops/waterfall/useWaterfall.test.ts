import { act, renderHook } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";

import { fetchBookData } from "../../../lib/api";
import { saveBlob } from "../../../lib/download";
import type { DataStruct } from "../../../lib/types";
import { useApp } from "../../../store/useApp";
import { useWaterfall } from "./useWaterfall";

vi.mock("../../../lib/download", () => ({ saveBlob: vi.fn() }));
vi.mock("../../../lib/api", () => ({ fetchBookData: vi.fn() }));

const mk = (rChannelVals: number[]): DataStruct => ({
  time: [10, 20, 30],
  values: rChannelVals.map((v) => [v]),
  labels: ["R"],
  units: ["cts"],
  metadata: {},
});

beforeEach(() => {
  vi.clearAllMocks();
  useApp.setState({
    datasets: [
      { id: "d1", name: "5K.dat", data: mk([1, 2, 3]) },
      { id: "d2", name: "10K.dat", data: mk([4, 5, 6]) },
      { id: "d3", name: "15K.dat", data: mk([7, 8, 9]) },
    ],
    activeId: "d1",
    selectedIds: ["d1", "d2", "d3"],
    status: "",
  });
});

describe("useWaterfall", () => {
  it("defaults the included set to the multi-selection and picks a shared channel", () => {
    const { result } = renderHook(() => useWaterfall());
    expect(result.current.count).toBe(3);
    expect(result.current.channels).toEqual(["R"]);
    expect(result.current.channel).toBe("R");
  });

  it("exposes the axis labels with units for a 3-D figure of the stack", () => {
    const { result } = renderHook(() => useWaterfall());
    expect(result.current.zLabel).toBe("R (cts)");
    expect(result.current.xLabel).toBe("x");
    act(() => {
      const d = useApp.getState().datasets;
      useApp.setState({ datasets: d.map((x) => ({ ...x, data: { ...x.data, metadata: { x_column_name: "H", x_column_unit: "T" } } })) });
    });
    expect(result.current.xLabel).toBe("H (T)");
  });

  it("opens with a graph left out (not ticked, with its reason), so the others still share a channel (S18 A-11)", () => {
    act(() => {
      const d = useApp.getState().datasets;
      useApp.setState({ datasets: [...d, { id: "g", name: "Graph1", data: mk([1, 2, 3]), linkedCurves: [] }], selectedIds: [] });
    });
    const { result } = renderHook(() => useWaterfall());
    expect(result.current.count).toBe(3);
    expect(result.current.datasets.find((x) => x.id === "g")).toMatchObject({ included: false, blocked: "a graph, not a sheet" });
    expect(result.current.channels).toEqual(["R"]);
  });

  it("names the sheet that breaks the shared channel", () => {
    act(() => {
      const d = useApp.getState().datasets;
      useApp.setState({ datasets: [...d, { id: "x", name: "other", data: { ...mk([1, 2, 3]), labels: ["Q"] } }], selectedIds: [] });
    });
    const { result } = renderHook(() => useWaterfall());
    expect(result.current.channels).toEqual([]);
    expect(result.current.noChannelNote).toBe("No channel is in every ticked sheet. “R” is in 3 of 4; “other” has no “R”. Untick it.");
  });

  it("excludes a dataset when unticked", () => {
    const { result } = renderHook(() => useWaterfall());
    act(() => result.current.setIncluded("d3", false));
    expect(result.current.count).toBe(2);
    // Two traces (d1, d2), aligned on the shared x grid.
    expect(result.current.aligned.ys).toHaveLength(2);
  });

  it("auto-spacing offsets each trace; aligned y reflects the stack", () => {
    const { result } = renderHook(() => useWaterfall());
    // ranges are all 2 (3−1, 6−4, 8... wait 9−7=2) → spacing 0.8×2 = 1.6
    expect(result.current.spacing).toBeCloseTo(1.6);
    // d1 (k=0) unshifted at x=10 → 1; d2 (k=1) → 4 + 1.6 = 5.6
    expect(result.current.aligned.ys[0][0]).toBeCloseTo(1);
    expect(result.current.aligned.ys[1][0]).toBeCloseTo(5.6);
  });

  it("manual spacing overrides auto", () => {
    const { result } = renderHook(() => useWaterfall());
    act(() => {
      result.current.setAutoSpace(false);
      result.current.setManualSpacing(100);
    });
    expect(result.current.spacing).toBe(100);
    expect(result.current.aligned.ys[1][0]).toBeCloseTo(104); // 4 + 100
  });

  // R9 code-review F2: `included` (feeding the `channels`/`series` memos,
  // and transitively `traces`/`aligned`) is memoized on `[datasets, excluded]`
  // — a bare `datasets.filter(...)` minted a fresh array identity on EVERY
  // render, defeating that whole memo chain regardless of its own deps. An
  // unrelated re-render (`setLogY`, which nothing here derives from) must
  // leave `aligned` at the SAME object identity.
  it("aligned stays referentially stable across an unrelated re-render (included memoization)", () => {
    const { result } = renderHook(() => useWaterfall());
    const before = result.current.aligned;
    act(() => result.current.setLogY(true));
    expect(result.current.aligned).toBe(before);
  });

  // R9 (POST_SPRINT_INDEPENDENT_REVIEW): `traces`'s useMemo lists
  // `resolvedSpacing`/`mode`/`reverse` individually rather than the `opts`
  // object built from them (see useWaterfall.ts's comment) — pin down that
  // `setMode`/`setReverse` alone (no spacing change) still recompute the
  // stack, so that exclusion can't silently regress into a stale `opts`.
  it("setMode('add' -> 'mul') recomputes the offset arithmetic", () => {
    const { result } = renderHook(() => useWaterfall());
    const before = result.current.aligned.ys[1][0]; // 4 + 1.6 = 5.6 (add)
    act(() => result.current.setMode("mul"));
    const after = result.current.aligned.ys[1][0]; // 4 * 1.6^1 = 6.4 (mul)
    expect(before).toBeCloseTo(5.6);
    expect(after).toBeCloseTo(6.4);
  });

  it("setReverse flips which trace sits at the zero offset", () => {
    const { result } = renderHook(() => useWaterfall());
    expect(result.current.aligned.ys[0][0]).toBeCloseTo(1); // d1 unshifted (k=0)
    act(() => result.current.setReverse(true));
    // Reversed stacking order shifts d1 by the OTHER end of the stack instead.
    expect(result.current.aligned.ys[0][0]).not.toBeCloseTo(1);
  });

  it("export writes a CSV blob (with and without offset)", async () => {
    const { result } = renderHook(() => useWaterfall());
    await act(async () => {
      await result.current.exportCSV(true);
    });
    await act(async () => {
      await result.current.exportCSV(false);
    });
    expect(saveBlob).toHaveBeenCalledTimes(2);
    const [, withName] = vi.mocked(saveBlob).mock.calls[0];
    const [, rawName] = vi.mocked(saveBlob).mock.calls[1];
    expect(withName).toContain("offset");
    expect(rawName).toContain("raw");
  });

  it("resolves every included dataset before exporting (#38)", async () => {
    const full: DataStruct = {
      time: [10, 20, 30, 40],
      values: [[7], [8], [9], [10]],
      labels: ["R"],
      units: ["cts"],
      metadata: {},
    };
    useApp.setState({
      datasets: [
        { id: "d1", name: "5K.dat", data: mk([1, 2, 3]) },
        {
          id: "d2",
          name: "book.opj",
          data: { time: [10], values: [[4]], labels: ["R"], units: ["cts"], metadata: {} },
          pending: { kind: "path", path: "/p.opj", bookId: "Book2", rows: 4, cols: 1 },
        },
      ],
      activeId: "d1",
      selectedIds: ["d1", "d2"],
      status: "",
    });
    vi.mocked(fetchBookData).mockResolvedValue(full);
    const { result } = renderHook(() => useWaterfall());

    await act(async () => {
      await result.current.exportCSV(true);
    });

    expect(useApp.getState().datasets[1].pending).toBeUndefined();
    expect(saveBlob).toHaveBeenCalledTimes(1);
  });

  it("reports a failed full-data load instead of rejecting silently", async () => {
    // Silent-failure audit (2026-10-01): the buttons fire `void exportCSV()`,
    // so a rejected resolve left no file and no status.
    useApp.setState({
      datasets: [
        { id: "d1", name: "5K.dat", data: mk([1, 2, 3]) },
        {
          id: "d2",
          name: "book.opj",
          data: { time: [10], values: [[4]], labels: ["R"], units: ["cts"], metadata: {} },
          pending: { kind: "path", path: "/p.opj", bookId: "Book2", rows: 4, cols: 1 },
        },
      ],
      activeId: "d1",
      selectedIds: ["d1", "d2"],
      status: "",
    });
    vi.mocked(fetchBookData).mockRejectedValue(new Error("source moved"));
    const { result } = renderHook(() => useWaterfall());

    await act(async () => {
      await expect(result.current.exportCSV(true)).resolves.toBeUndefined();
    });

    expect(saveBlob).not.toHaveBeenCalled();
    expect(useApp.getState().status).toContain("waterfall export failed");
    expect(useApp.getState().status).toContain("source moved");
  });
});
