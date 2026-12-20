import { renderHook, waitFor } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";

import { act } from "@testing-library/react";

import {
  hysteresisAnalysis,
  subtractHysteresisBackground,
} from "../../../lib/api/magnetometry";
import type { DataStruct } from "../../../lib/types";
import { seedAnalysisSelection, useAnalysisSelection } from "../../../store/analysisSelection";
import { useApp } from "../../../store/useApp";
import { useHysteresis } from "./useHysteresis";

vi.mock("../../../lib/api/magnetometry", () => ({
  hysteresisAnalysis: vi.fn(), hysteresisLoops: vi.fn(async () => ({ loops: [], notes: [] })),
  subtractHysteresisBackground: vi.fn(),
}));

// The backend (and so the client guard) needs >= 20 points: every fixture is
// its original few rows followed by this 20-row tail.
const TAIL_H = Array.from({ length: 20 }, (_, i) => 3 + i);
const TAIL_M = TAIL_H.map((x) => x / 2);

const DATA: DataStruct = {
  time: [-2, -1, 0, 1, 2, ...TAIL_H], // H
  values: [[-1], [-0.5], [0], [0.5], [1], ...TAIL_M.map((x) => [x])], // M
  labels: ["M"],
  units: ["emu"],
  metadata: { x_column_name: "Magnetic Field", x_column_unit: "Oe" },
};

beforeEach(() => {
  vi.clearAllMocks();
  useAnalysisSelection.getState().clear();
  vi.mocked(hysteresisAnalysis).mockResolvedValue({ Hc: 0.1, Mr: 0.2, Ms: 1.0 });
  const datasets = [{ id: "d1", name: "mvsh.dat", data: DATA }];
  useApp.setState({
    datasets,
    activeId: "d1",
    selectedIds: [],
    xKey: null,
    yKeys: null,
    seriesOrder: null,
    resolveDataset: async (id: string) => useApp.getState().datasets.find((dataset) => dataset.id === id),
  });
});

describe("useHysteresis", () => {
  it("runs the M-H analysis on the full loop when nothing is excluded", async () => {
    const { result } = renderHook(() => useHysteresis());
    await waitFor(() => expect(result.current.result).not.toBeNull());
    expect(hysteresisAnalysis).toHaveBeenCalledWith({
      h: [-2, -1, 0, 1, 2, ...TAIL_H],
      m: [-1, -0.5, 0, 0.5, 1, ...TAIL_M],
      field_unit: "Oe",
    });
    expect(result.current.result?.Hc).toBe(0.1);
  });

  it("uses the plotted H (X) and M (primary Y) on multi-column data (audit P1 #1)", async () => {
    const multi: DataStruct = {
      time: [0, 1, 2, 3, ...TAIL_H.map((x) => x + 10)], // a timestamp column — NOT the field
      values: [[-2, -1], [-1, -0.5], [1, 0.5], [2, 1], ...TAIL_H.map((x, i) => [x, TAIL_M[i]])], // [Field, Moment]
      labels: ["Field", "Moment"],
      units: ["Oe", "emu"],
      metadata: {},
    };
    useApp.setState({
      datasets: [{ id: "d1", name: "mvsh.dat", data: multi }],
      activeId: "d1",
      xKey: 0, // Field
      yKeys: [1], // Moment
      seriesOrder: null,
    });
    const { result } = renderHook(() => useHysteresis());
    await waitFor(() => expect(result.current.result).not.toBeNull());
    expect(hysteresisAnalysis).toHaveBeenCalledWith({
      h: [-2, -1, 1, 2, ...TAIL_H], // Field channel, NOT the timestamp
      m: [-1, -0.5, 0.5, 1, ...TAIL_M], // Moment channel, NOT values[0]=Field
      field_unit: "Oe",
    });
  });

  it("honors row exclusion (#50): a masked outlier drops from Hc/Mr/Ms", async () => {
    useApp.setState({
      datasets: [{ id: "d1", name: "mvsh.dat", data: DATA, excludedRows: [2] }],
      activeId: "d1",
    });
    const { result } = renderHook(() => useHysteresis());
    await waitFor(() => expect(result.current.result).not.toBeNull());
    expect(hysteresisAnalysis).toHaveBeenCalledWith({
      h: [-2, -1, 1, 2, ...TAIL_H], // H=0 row dropped
      m: [-1, -0.5, 0.5, 1, ...TAIL_M],
      field_unit: "Oe",
    });
  });

  it("refuses a temperature axis instead of running hysteresis math on M(T)", async () => {
    useApp.setState({
      datasets: [{
        id: "d1",
        name: "mvst.dat",
        data: {
          ...DATA,
          metadata: { technique: "magnetometry.mvst", x_column_name: "Temperature", x_column_unit: "K" },
        },
      }],
      activeId: "d1",
    });
    const { result } = renderHook(() => useHysteresis());
    await waitFor(() => expect(result.current.error).toContain("not a declared magnetic field"));
    expect(hysteresisAnalysis).not.toHaveBeenCalled();
    await act(async () => { await result.current.subtractBackground(); });
    expect(subtractHysteresisBackground).not.toHaveBeenCalled();
  });

  it("refuses background subtraction when the reviewed source changes during lazy loading", async () => {
    const other = { id: "d2", name: "other.dat", data: DATA };
    useApp.setState({ datasets: [{ id: "d1", name: "mvsh.dat", data: DATA }, other], activeId: "d1" });
    const { result } = renderHook(() => useHysteresis());
    await waitFor(() => expect(result.current.result).not.toBeNull());

    let release!: () => void;
    useApp.setState({
      resolveDataset: (id: string) => id === "d1"
        ? new Promise((resolve) => { release = () => resolve(useApp.getState().datasets[0]); })
        : Promise.resolve(other),
    });
    let pending!: Promise<void>;
    act(() => { pending = result.current.subtractBackground(); });
    await waitFor(() => expect(result.current.bgBusy).toBe(true));
    act(() => { useApp.getState().setActive("d2"); });
    release();
    await act(async () => { await pending; });

    expect(subtractHysteresisBackground).not.toHaveBeenCalled();
    expect(result.current.error).toContain("inputs changed");
    expect(useApp.getState().datasets).toHaveLength(2);
  });

  it("does not fall back to an unrelated active worksheet when the reviewed source disappears", async () => {
    const other = { id: "d2", name: "other.dat", data: DATA };
    useApp.setState({ datasets: [{ id: "d1", name: "mvsh.dat", data: DATA }, other], activeId: "d1" });
    seedAnalysisSelection("hysteresis", "library");
    useApp.setState({ datasets: [other], activeId: "d2" });

    const { result } = renderHook(() => useHysteresis());
    expect(result.current.active).toBeNull();
    expect(hysteresisAnalysis).not.toHaveBeenCalled();
  });

  it("does not silently analyze column zero when the reviewed response is empty", async () => {
    const selection = seedAnalysisSelection("hysteresis", "library");
    useAnalysisSelection.getState().setSelection("hysteresis", {
      ...selection,
      items: selection.items.map((item) => ({ ...item, yKeys: [] })),
    });

    const { result } = renderHook(() => useHysteresis());
    await waitFor(() => expect(result.current.error).toBe("No response column is available to analyze."));
    expect(hysteresisAnalysis).not.toHaveBeenCalled();
  });
});

// BUG-021 finding 2: the owner's gapped loop 422'd here too. `JSON.stringify`
// writes a NaN as `null`, pydantic `list[float]` rejects each one, and THIS
// effect fires automatically on dataset activation — so the workshop failed
// before it could show anything.
const GAPPED: DataStruct = {
  time: [-2, -1, 0, 1, 2, ...TAIL_H],
  values: [[-1], [Number.NaN], [0], [0.5], [1], ...TAIL_M.map((x) => [x])],
  labels: ["M"],
  units: ["emu"],
  metadata: { x_column_name: "Magnetic Field", x_column_unit: "Oe" },
};

describe("useHysteresis — gaps (NaN) never reach the wire", () => {
  it("the auto-analysis drops gap rows instead of sending null", async () => {
    useApp.setState({
      datasets: [{ id: "d1", name: "mvsh.dat", data: GAPPED }],
      activeId: "d1",
    });
    const { result } = renderHook(() => useHysteresis());
    await waitFor(() => expect(result.current.result).not.toBeNull());
    const body = vi.mocked(hysteresisAnalysis).mock.calls[0][0];
    expect(body).toEqual({ h: [-2, 0, 1, 2, ...TAIL_H], m: [-1, 0, 0.5, 1, ...TAIL_M], field_unit: "Oe" });
    expect(JSON.stringify(body)).not.toContain("null");
  });

  it("TELLS the user rows were excluded — it never drops them silently", async () => {
    useApp.setState({
      datasets: [{ id: "d1", name: "mvsh.dat", data: GAPPED }],
      activeId: "d1",
    });
    const { result } = renderHook(() => useHysteresis());
    await waitFor(() => expect(result.current.result).not.toBeNull());
    expect(result.current.warning).toContain("1 of 25 rows are gaps");
  });

  it("says nothing when there is nothing to say (a gap-free loop)", async () => {
    const { result } = renderHook(() => useHysteresis());
    await waitFor(() => expect(result.current.result).not.toBeNull());
    expect(result.current.warning).toBeNull();
  });

  it("the background subtract drops gaps and restores them on their own rows", async () => {
    useApp.setState({
      datasets: [{ id: "d1", name: "mvsh.dat", data: GAPPED }],
      activeId: "d1",
    });
    vi.mocked(subtractHysteresisBackground).mockResolvedValue({
      corrected: [-1.1, 0.1, 0.6, 1.1, ...TAIL_M.map((x) => x + 0.1)],
      slope: 1,
      offset: 2,
    });
    const { result } = renderHook(() => useHysteresis());
    await waitFor(() => expect(result.current.result).not.toBeNull());
    await act(async () => {
      await result.current.subtractBackground();
    });

    const body = vi.mocked(subtractHysteresisBackground).mock.calls[0][0];
    expect(body.m).toEqual([-1, 0, 0.5, 1, ...TAIL_M]);
    expect(JSON.stringify(body)).not.toContain("null");

    const out = useApp.getState().datasets[1].data;
    expect(out.time).toEqual(GAPPED.time); // the full original field column
    expect(out.values[0]).toEqual([-1.1]);
    expect(Number.isNaN(out.values[1][0])).toBe(true); // the gap is still a gap
    expect(out.values[2]).toEqual([0.1]);
    expect(out.values[4]).toEqual([1.1]);
  });

  it("refuses before the request when too little finite data remains", async () => {
    useApp.setState({
      datasets: [
        {
          id: "d1",
          name: "mvsh.dat",
          data: { ...GAPPED, values: [...Array.from({ length: 24 }, () => [Number.NaN]), [1]] },
        },
      ],
      activeId: "d1",
    });
    const { result } = renderHook(() => useHysteresis());
    // The auto-analysis refuses first (the 20-point floor); the background subtract then says why.
    await waitFor(() => expect(result.current.error).toContain("usable points"));
    await act(async () => {
      await result.current.subtractBackground();
    });
    expect(subtractHysteresisBackground).not.toHaveBeenCalled();
    expect(result.current.error).toContain("1 of 25 rows");
    expect(useApp.getState().datasets).toHaveLength(1);
  });
});

// Round-3 plot audit: the derived loop and the readout must say WHAT they are.
const MULTI: DataStruct = {
  time: [0, 1, 2, 3, 4, ...TAIL_H.map((x) => x + 10)], // a timestamp column — NOT the field
  values: [[-2, -1], [-1, -0.5], [0, 0], [1, 0.5], [2, 1], ...TAIL_H.map((x, i) => [x, TAIL_M[i]])], // [Field, Moment]
  labels: ["Field", "Moment"],
  units: ["Oe", "emu"],
  metadata: { x_column_name: "Time Stamp", x_column_unit: "sec" },
};

describe("useHysteresis — axis identity of the readout and the derived loop", () => {
  it("reports the plotted H and M units for the parameter table", async () => {
    useApp.setState({
      datasets: [{ id: "d1", name: "mvsh.dat", data: MULTI }],
      activeId: "d1",
      xKey: 0,
      yKeys: [1],
    });
    const { result } = renderHook(() => useHysteresis());
    await waitFor(() => expect(result.current.result).not.toBeNull());
    expect(result.current.units).toEqual({ h: "Oe", m: "emu" });
  });

  it("reads the H unit from the x-column hints when the field is the x column", async () => {
    useApp.setState({
      datasets: [
        {
          id: "d1",
          name: "vsm.dat",
          data: { ...DATA, metadata: { x_column_name: "Magnetic Field", x_column_unit: "Oe" } },
        },
      ],
      activeId: "d1",
    });
    const { result } = renderHook(() => useHysteresis());
    await waitFor(() => expect(result.current.result).not.toBeNull());
    expect(result.current.units).toEqual({ h: "Oe", m: "emu" });
  });

  it("stamps the plotted field's identity on the (bg-sub) loop, not the source time column", async () => {
    useApp.setState({
      datasets: [{ id: "d1", name: "mvsh.dat", data: MULTI }],
      activeId: "d1",
      xKey: 0,
      yKeys: [1],
    });
    vi.mocked(subtractHysteresisBackground).mockResolvedValue({
      corrected: [-1, -0.5, 0, 0.5, 1, ...TAIL_M],
      slope: 1,
      offset: 2,
    });
    const { result } = renderHook(() => useHysteresis());
    await waitFor(() => expect(result.current.result).not.toBeNull());
    await act(async () => {
      await result.current.subtractBackground();
    });
    const out = useApp.getState().datasets[1].data;
    expect(out.time).toEqual([-2, -1, 0, 1, 2, ...TAIL_H]);
    expect(out.metadata.x_column_name).toBe("Field");
    expect(out.metadata.x_column_unit).toBe("Oe");
  });
});
