import { act, renderHook } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";

import { fftThickness } from "../../../lib/api/reductions";
import type { DataStruct } from "../../../lib/types";
import { useApp } from "../../../store/useApp";
import { useFftThickness } from "./useFftThickness";

vi.mock("../../../lib/api/reductions", () => ({
  fftThickness: vi.fn(),
}));

const scan: DataStruct = {
  time: [10, 20, 30, 40],
  values: [[1], [2], [3], [4]],
  labels: ["Intensity"],
  units: ["cps"],
  metadata: { x_column_name: "2-Theta", x_column_unit: "deg" },
};

beforeEach(() => {
  vi.clearAllMocks();
  useApp.setState({
    datasets: [{ id: "d1", name: "xrd.dat", data: scan }],
    activeId: "d1",
    status: "",
  });
});

describe("useFftThickness", () => {
  it("computes over the active dataset's first channel with auto range", async () => {
    vi.mocked(fftThickness).mockResolvedValue({
      thickness_nm: 55.5,
      uncertainty_nm: 1.2,
      wavelength_a: 1.5406,
      two_theta_range: [10, 40],
      fft_magnitude: [0, 1, 2],
      thickness_axis: [0, 10, 20],
      n_points: 4,
    });
    const { result } = renderHook(() => useFftThickness());

    await act(async () => {
      await result.current.compute();
    });

    expect(fftThickness).toHaveBeenCalledWith({
      two_theta_deg: [10, 20, 30, 40],
      intensity: [1, 2, 3, 4],
      wavelength_a: 1.5406,
      two_theta_min: undefined,
      two_theta_max: undefined,
      window: "hann",
      max_thickness_nm: 200,
      x_axis: "two_theta_deg",
    });
    expect(result.current.result?.thickness_nm).toBe(55.5);
  });

  it("sends a Q axis as Q, with no wavelength", async () => {
    vi.mocked(fftThickness).mockResolvedValue({
      thickness_nm: 15, uncertainty_nm: 1, wavelength_a: null, two_theta_range: [0.1, 0.4],
      fft_magnitude: [0], thickness_axis: [0], n_points: 4,
    });
    useApp.setState({
      datasets: [{ id: "d1", name: "r.refl", data: { ...scan, time: [0.1, 0.2, 0.3, 0.4], metadata: { x_column_name: "Qz", x_column_unit: "1/Ang" } } }],
      activeId: "d1",
    });
    const { result } = renderHook(() => useFftThickness());
    expect(result.current.xAxis).toBe("q_inv_angstrom");
    await act(async () => {
      await result.current.compute();
    });
    expect(fftThickness).toHaveBeenCalledWith(expect.objectContaining({ x_axis: "q_inv_angstrom", wavelength_a: undefined, two_theta_deg: [0.1, 0.2, 0.3, 0.4] }));
  });

  it("refuses an axis it cannot name, until the user declares one", async () => {
    useApp.setState({
      datasets: [{ id: "d1", name: "t.dat", data: { ...scan, metadata: { x_column_name: "Temperature", x_column_unit: "K" } } }],
      activeId: "d1",
    });
    const { result } = renderHook(() => useFftThickness());
    expect(result.current.xAxis).toBeNull();
    await act(async () => {
      await result.current.compute();
    });
    expect(fftThickness).not.toHaveBeenCalled();
    expect(result.current.error).toMatch(/not recognised as 2θ in degrees or Q/);
    act(() => result.current.setXAxisChoice("q_inv_nm"));
    expect(result.current.xAxis).toBe("q_inv_nm");
  });

  it("passes an explicit 2-theta range once set", async () => {
    vi.mocked(fftThickness).mockResolvedValue({
      thickness_nm: 10, uncertainty_nm: null, wavelength_a: 1.5406,
      two_theta_range: [15, 35], fft_magnitude: [], thickness_axis: [], n_points: 2,
    });
    const { result } = renderHook(() => useFftThickness());
    act(() => {
      result.current.setTwoThetaMin(15);
      result.current.setTwoThetaMax(35);
    });
    await act(async () => {
      await result.current.compute();
    });
    expect(fftThickness).toHaveBeenCalledWith(
      expect.objectContaining({ two_theta_min: 15, two_theta_max: 35 }),
    );
  });

  it("adds the FFT spectrum to the library on toLibrary", async () => {
    vi.mocked(fftThickness).mockResolvedValue({
      thickness_nm: 55.5, uncertainty_nm: null, wavelength_a: 1.5406,
      two_theta_range: [10, 40], fft_magnitude: [0, 1, 2], thickness_axis: [0, 10, 20], n_points: 4,
    });
    const { result } = renderHook(() => useFftThickness());
    await act(async () => {
      await result.current.compute();
    });
    act(() => result.current.toLibrary());

    const datasets = useApp.getState().datasets;
    expect(datasets).toHaveLength(2);
    expect(datasets[1].data.time).toEqual([0, 10, 20]);
    expect(datasets[1].data.values).toEqual([[0], [1], [2]]);
    expect(datasets[1].data.labels).toEqual(["FFT magnitude"]);
  });

  it("names the library sheet's axes (X Thickness in nm, not \"x\") and stays on its own spectrum (S19)", async () => {
    vi.mocked(fftThickness).mockResolvedValue({
      thickness_nm: 55.5, uncertainty_nm: null, wavelength_a: 1.5406,
      two_theta_range: [10, 40], fft_magnitude: [0, 1, 2], thickness_axis: [0, 10, 20], n_points: 4,
    });
    const { result } = renderHook(() => useFftThickness());
    await act(async () => {
      await result.current.compute();
    });
    act(() => result.current.toLibrary());
    const added = useApp.getState().datasets[1]!;
    expect(added.data.metadata).toMatchObject({ x_column_name: "Thickness", x_column_unit: "nm", reduction: "fft-thickness" });
    expect(added.data.units).toEqual(["arb. units"]);
    // the window keeps reading its own scan: no flip to the new sheet and its "x axis is x" refusal
    expect(useApp.getState().activeId).toBe("d1");
    expect(result.current.active?.id).toBe("d1");
    expect(result.current.result?.thickness_nm).toBe(55.5);
    expect(result.current.error).toBeNull();
  });

  it("records the 2θ axis it read (the worksheet's own X) as the input X range (acceptance C9)", async () => {
    vi.mocked(fftThickness).mockResolvedValue({
      thickness_nm: 55.5, uncertainty_nm: null, wavelength_a: 1.5406,
      two_theta_range: [10, 40], fft_magnitude: [0, 1, 2], thickness_axis: [0, 10, 20], n_points: 4,
    });
    const { result } = renderHook(() => useFftThickness());
    await act(async () => {
      await result.current.compute();
    });
    act(() => result.current.toLibrary());
    const inputs = useApp.getState().analysisResults[0]?.parameters?.["inputs"];
    expect(inputs).toMatchObject({ items: [{ datasetId: "d1", xRange: [10, 40] }] });
  });

  it("surfaces the API's error message", async () => {
    vi.mocked(fftThickness).mockRejectedValue(new Error("range too narrow"));
    const { result } = renderHook(() => useFftThickness());
    await act(async () => {
      await result.current.compute();
    });
    expect(result.current.error).toBe("range too narrow");
    expect(result.current.result).toBeNull();
  });

  it("resets the result and channel when the active dataset changes", async () => {
    vi.mocked(fftThickness).mockResolvedValue({
      thickness_nm: 5, uncertainty_nm: null, wavelength_a: 1.5406,
      two_theta_range: [10, 40], fft_magnitude: [], thickness_axis: [], n_points: 4,
    });
    const { result, rerender } = renderHook(() => useFftThickness());
    await act(async () => {
      await result.current.compute();
    });
    expect(result.current.result).not.toBeNull();

    act(() => {
      useApp.setState({
        datasets: [
          { id: "d1", name: "xrd.dat", data: scan },
          { id: "d2", name: "xrd2.dat", data: scan },
        ],
        activeId: "d2",
      });
    });
    rerender();
    expect(result.current.result).toBeNull();
  });

  describe("commit contract (lane RL4)", () => {
    const res = {
      thickness_nm: 55.5, uncertainty_nm: null, wavelength_a: 1.5406,
      two_theta_range: [10, 40] as [number, number], fft_magnitude: [0, 1, 2], thickness_axis: [0, 10, 20], n_points: 4,
    };
    async function computed() {
      vi.mocked(fftThickness).mockResolvedValue(res);
      const hook = renderHook(() => useFftThickness());
      await act(async () => { await hook.result.current.compute(); });
      return hook;
    }

    // Adding activates the output, which resets the tool; going back to the
    // source and running the same computation is the repeat Add.
    const again = async (hook: Awaited<ReturnType<typeof computed>>) => {
      act(() => useApp.getState().setActive("d1"));
      await act(async () => { await hook.result.current.compute(); });
    };
    const fresh = () => useApp.setState({ analysisResults: [], history: [], future: [], staleDatasets: [], recalcMode: "manual" });

    it("a repeat Add creates no duplicate and says why (fail-before: it added a second worksheet)", async () => {
      fresh();
      const hook = await computed();
      act(() => hook.result.current.toLibrary());
      await again(hook);
      expect(hook.result.current.addDisabledReason).toContain("Already added");
      act(() => hook.result.current.toLibrary());
      expect(useApp.getState().datasets).toHaveLength(2);
      expect(useApp.getState().analysisResults).toHaveLength(1);
    });

    it("Add is one undo step and can be added again after Undo", async () => {
      fresh();
      const hook = await computed();
      act(() => hook.result.current.toLibrary());
      act(() => useApp.getState().undo());
      expect(useApp.getState().datasets).toHaveLength(1);
      expect(useApp.getState().analysisResults).toHaveLength(0);
      await again(hook);
      act(() => hook.result.current.toLibrary());
      expect(useApp.getState().datasets).toHaveLength(2);
    });

    it("marks the output stale when the source changes (manual mode)", async () => {
      fresh();
      const hook = await computed();
      act(() => hook.result.current.toLibrary());
      const outId = useApp.getState().datasets[1].id;
      act(() => useApp.getState().touchDataset("d1"));
      expect(useApp.getState().staleDatasets).toContain(outId);
    });
  });
});
