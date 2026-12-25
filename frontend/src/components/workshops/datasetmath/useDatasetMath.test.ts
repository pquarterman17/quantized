import { act, renderHook } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";

import { datasetAlgebra } from "../../../lib/api/datasetAlgebra";
import { useDatasetMathSeed } from "../../../lib/datasetMathSeed";
import type { DataStruct } from "../../../lib/types";
import { useApp } from "../../../store/useApp";
import { useDatasetMath } from "./useDatasetMath";

vi.mock("../../../lib/api/datasetAlgebra", () => ({
  datasetAlgebra: vi.fn(),
}));

const a: DataStruct = { time: [1, 2, 3], values: [[10], [20], [30]], labels: ["A"], units: ["x"], metadata: {} };
const b: DataStruct = { time: [1, 2, 3], values: [[1], [2], [3]], labels: ["B"], units: ["x"], metadata: {} };

beforeEach(() => {
  vi.clearAllMocks();
  useApp.setState({
    datasets: [
      { id: "d1", name: "scan1.dat", data: a },
      { id: "d2", name: "scan2.dat", data: b },
    ],
    activeId: "d1",
    status: "",
  });
});

describe("useDatasetMath", () => {
  it("defaults A to the active dataset and B to a different one", () => {
    const { result } = renderHook(() => useDatasetMath());
    expect(result.current.idA).toBe("d1");
    expect(result.current.idB).toBe("d2");
  });

  it("posts A∘B with the chosen op + interp and writes a new dataset", async () => {
    const out: DataStruct = { ...a, values: [[9], [18], [27]], labels: ["A - B"] };
    vi.mocked(datasetAlgebra).mockResolvedValue(out);
    const { result } = renderHook(() => useDatasetMath());

    await act(async () => {
      await result.current.compute();
    });

    expect(datasetAlgebra).toHaveBeenCalledWith({
      dataset_a: a, dataset_b: b, operation: "A-B", interp_method: "pchip",
    });
    const ds = useApp.getState().datasets;
    expect(ds).toHaveLength(3);
    expect(ds[2].name).toBe("scan1 − scan2");
    // The backend result, plus the P2.5 provenance: operands and the
    // (empty — same units, same x) warning list.
    expect(ds[2].data).toEqual({
      ...out,
      metadata: { algebra_operands: ["scan1.dat", "scan2.dat"], worksheet_transform: "algebra", transform_warnings: [] },
    });
  });

  it("previews unit mismatches and blocks Combine until acknowledged for THIS pick", async () => {
    useApp.setState({
      datasets: [
        { id: "d1", name: "scan1.dat", data: a },
        { id: "d2", name: "scan2.dat", data: { ...b, units: ["y"] } },
        { id: "d3", name: "scan3.dat", data: { ...b, units: ["z"] } },
      ],
    });
    vi.mocked(datasetAlgebra).mockResolvedValue(a);
    const { result } = renderHook(() => useDatasetMath());
    expect(result.current.warnings.map((w) => w.code)).toEqual(["unit-mismatch"]);
    expect(result.current.blockedByUnits).toBe(true);

    // compute() itself refuses too (a keyboard path must not bypass the gate).
    await act(async () => {
      await result.current.compute();
    });
    expect(useApp.getState().datasets).toHaveLength(3);
    expect(result.current.error).toContain("units differ");

    act(() => result.current.setUnitsAcknowledged(true));
    expect(result.current.blockedByUnits).toBe(false);
    // A different B is a different question — the acknowledgment does not carry.
    act(() => result.current.setIdB("d3"));
    expect(result.current.blockedByUnits).toBe(true);
    act(() => result.current.setUnitsAcknowledged(true));
    await act(async () => {
      await result.current.compute();
    });
    const made = useApp.getState().datasets[3];
    expect(made.data.metadata.transform_warnings).toEqual([
      expect.stringContaining("Y units differ"),
    ]);
  });

  it("passes a changed operation and interpolation through", async () => {
    vi.mocked(datasetAlgebra).mockResolvedValue(a);
    const { result } = renderHook(() => useDatasetMath());
    act(() => {
      result.current.setOperation("A/B");
      result.current.setInterp("linear");
    });
    await act(async () => {
      await result.current.compute();
    });
    expect(datasetAlgebra).toHaveBeenCalledWith({
      dataset_a: a, dataset_b: b, operation: "A/B", interp_method: "linear",
    });
  });

  it("refuses to compute when a picked dataset is missing", async () => {
    const { result } = renderHook(() => useDatasetMath());
    act(() => result.current.setIdB("ghost"));
    await act(async () => {
      await result.current.compute();
    });
    expect(datasetAlgebra).not.toHaveBeenCalled();
    expect(result.current.error).toContain("pick two");
  });

  it("surfaces a backend error", async () => {
    vi.mocked(datasetAlgebra).mockRejectedValue(new Error("operation must be one of"));
    const { result } = renderHook(() => useDatasetMath());
    await act(async () => {
      await result.current.compute();
    });
    expect(result.current.error).toContain("operation");
    expect(useApp.getState().datasets).toHaveLength(2); // nothing added
  });

  // Forced race (docs/testing.md): the request is held pending, the gesture
  // lands inside that window, then the answer arrives. No timing involved.
  function held(): { release: (d: DataStruct) => void } {
    // The deferred exists before compute() starts, so a release can never be a no-op.
    let release: (d: DataStruct) => void = () => undefined;
    const pending = new Promise<DataStruct>((r) => { release = r; });
    vi.mocked(datasetAlgebra).mockImplementation(() => pending);
    return { release };
  }

  it("forces the Cancel race: an answer arriving after Cancel creates nothing and shows no error", async () => {
    const h = held();
    const { result } = renderHook(() => useDatasetMath());
    let run: Promise<void> = Promise.resolve();
    act(() => { run = result.current.compute(); });
    expect(result.current.busy).toBe(true);
    act(() => result.current.cancel());
    expect(result.current.busy).toBe(false);
    await act(async () => {
      h.release(a);
      await run;
    });
    expect(useApp.getState().datasets).toHaveLength(2);
    expect(useApp.getState().macroSteps ?? []).toHaveLength(0);
    expect(result.current.error).toBeNull();
  });

  it("forces the Close race: unmounting mid-Combine creates nothing", async () => {
    const h = held();
    const { result, unmount } = renderHook(() => useDatasetMath());
    let run: Promise<void> = Promise.resolve();
    act(() => { run = result.current.compute(); });
    unmount();
    await act(async () => {
      h.release(a);
      await run;
    });
    expect(useApp.getState().datasets).toHaveLength(2);
  });

  it("a worksheet that vanished mid-Combine says so, never 'the units differ'", async () => {
    const h = held();
    const { result } = renderHook(() => useDatasetMath());
    let run: Promise<void> = Promise.resolve();
    act(() => { run = result.current.compute(); });
    act(() => useApp.setState({ datasets: useApp.getState().datasets.filter((d) => d.id !== "d2") }));
    await act(async () => {
      h.release(a);
      await run;
    });
    expect(useApp.getState().datasets).toHaveLength(1);
    expect(result.current.error).toBeTruthy();
    expect(result.current.error).not.toContain("units differ");
  });
});

describe("useDatasetMath — the Library's bulk row", () => {
  it("opens on the pair the row handed over, once", () => {
    const [first, second] = useApp.getState().datasets.map((d) => d.id);
    useDatasetMathSeed.setState({ pair: [second!, first!] });
    const { result } = renderHook(() => useDatasetMath());
    expect([result.current.idA, result.current.idB]).toEqual([second, first]);
    expect(useDatasetMathSeed.getState().pair).toBeNull();
  });
});
