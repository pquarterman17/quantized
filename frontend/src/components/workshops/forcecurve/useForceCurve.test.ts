import { act, renderHook } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { forceAnalyze } from "../../../lib/api/forceCurve";
import { useApp } from "../../../store/useApp";
import { useForceCurve } from "./useForceCurve";

vi.mock("../../../lib/api/forceCurve", () => ({
  forceHeader: vi.fn(async (meta: Record<string, unknown>) => ({
    spring_constant: typeof meta["k"] === "number" ? { value: meta["k"], source: "header" } : null,
    sensitivity: null,
  })),
  forceAnalyze: vi.fn(),
}));

const sheet = (id: string, k: number | null, extra: object = {}) => ({
  id, name: id, ...extra,
  data: {
    time: [0, 1, 2], values: [[0], [1], [2]], labels: ["deflection"], units: ["V"],
    metadata: k === null ? {} : { k },
  },
});

beforeEach(() => {
  vi.useFakeTimers();
  vi.mocked(forceAnalyze).mockReset().mockImplementation(() => new Promise(() => undefined));
  useApp.setState({ datasets: [sheet("a", 1)], activeId: "a" });
});
afterEach(() => vi.useRealTimers());

const settle = () => act(() => vi.advanceTimersByTimeAsync(300));

describe("useForceCurve", () => {
  it("takes the new header's calibration when the worksheet is re-imported", async () => {
    const { result } = renderHook(() => useForceCurve());
    await settle();
    expect(result.current.s.spring.text).toBe("1");
    act(() => useApp.setState({ datasets: [sheet("a", 2)] })); // same worksheet, new file contents
    await settle();
    expect(result.current.s.spring.text).toBe("2");
    act(() => useApp.setState({ datasets: [sheet("a", null)] })); // the new file states none
    await settle();
    expect(result.current.s.spring.text).toBe("");
  });

  it("keeps a typed calibration across a re-import", async () => {
    const { result } = renderHook(() => useForceCurve());
    await settle();
    act(() => result.current.set({ spring: { text: "7", source: "typed", from: "" } }));
    act(() => useApp.setState({ datasets: [sheet("a", 2)] }));
    await settle();
    expect(result.current.s.spring.text).toBe("7");
  });

  it("reads each picked column in its own unit, never as a unit the picker happens to list", async () => {
    const data = { time: [0, 1, 2], values: [[0, 1, 2], [1, 2, 3], [2, 3, 4]], labels: ["z", "deflection", "other"], units: ["pm", "N", "nN"], metadata: {} };
    useApp.setState({ datasets: [{ ...sheet("a", null), data }] });
    const { result } = renderHook(() => useForceCurve());
    await settle();
    expect([result.current.s.zUnit, result.current.s.deflUnit]).toEqual(["pm", "N"]);
    act(() => result.current.setPicks({ defl: 2 }));
    expect(result.current.s.deflUnit).toBe("nN");
  });

  it("reads each line against its own Z when a WSxM sheet keeps two", async () => {
    const data = {
      time: [0, 1, 2], values: [[1, 2, 3], [2, 1, 4], [3, 0, 5]],
      labels: ["Normal force 1 forward", "Z backward", "Normal force 1 backward"], units: ["V", "nm", "V"],
      metadata: { wsxm_curves: 1, x_column_name: "Z forward", x_column_unit: "nm", column_designations: { "Normal force 1 forward": "Y", "Z backward": "X", "Normal force 1 backward": "Y" } },
    };
    useApp.setState({ datasets: [{ ...sheet("a", null), data }] });
    const load = vi.fn(async () => ({ id: "a", name: "a", data }));
    useApp.setState({ resolveDataset: load as never });
    const { result } = renderHook(() => useForceCurve());
    await settle();
    const body = vi.mocked(forceAnalyze).mock.calls.at(-1)![0];
    expect([body.z, body.y, body.z_retract, body.y_retract]).toEqual([[0, 1, 2], [1, 2, 3], [2, 1, 0], [3, 4, 5]]);
    // another line brings its own Z
    act(() => result.current.setPicks({ defl: 2 }));
    expect(result.current.picks.z).toBe(1);
  });

  it("drops the failure of a run for a worksheet the user has left", async () => {
    let fail: (e: Error) => void = () => undefined;
    vi.mocked(forceAnalyze).mockImplementation(() => new Promise((_r, reject) => { fail = reject; }));
    const two = { ...sheet("a", 1), data: { ...sheet("a", 1).data, values: [[0, 1], [1, 2], [2, 3]], labels: ["z", "deflection"], units: ["nm", "V"] } };
    useApp.setState({ datasets: [two] });
    const { result } = renderHook(() => useForceCurve());
    await settle();
    // A lazy worksheet that has not loaded: nothing is run for it.
    act(() => useApp.setState({ datasets: [two, { ...two, id: "b", pending: { kind: "origin" } as never }], activeId: "b" }));
    await act(async () => fail(new Error("no contact point")));
    expect(result.current.error).toBeNull();
    expect(result.current.busy).toBe(false);
  });
});
