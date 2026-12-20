import { act, renderHook } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";

import { reflectivityFft } from "../../../lib/api/reductions";
import type { SuperlatticeResult } from "../../../lib/reductionTypes";
import type { DataStruct } from "../../../lib/types";
import { useApp } from "../../../store/useApp";
import { useReflectivityFft } from "./useReflectivityFft";

vi.mock("../../../lib/api/reductions", () => ({
  reflectivityFft: vi.fn(),
}));

const scan: DataStruct = {
  time: [0.01, 0.05, 0.09, 0.12],
  values: [[1], [0.5], [0.2], [0.1]],
  labels: ["R"],
  units: [""],
  metadata: { x_column_name: "2-Theta", x_column_unit: "deg" },
};

const NO_SL: SuperlatticeResult = {
  detected: false,
  bilayer_period_nm: null,
  total_thickness_nm: null,
  n_repeats: null,
  sublayer_a_nm: null,
  sublayer_b_nm: null,
  suppressed_orders: [],
};

beforeEach(() => {
  vi.clearAllMocks();
  useApp.setState({
    datasets: [{ id: "d1", name: "xrr.dat", data: scan }],
    activeId: "d1",
    status: "",
  });
});

describe("useReflectivityFft", () => {
  it("defaults to XRR mode and requires a wavelength", async () => {
    const { result } = renderHook(() => useReflectivityFft());
    act(() => result.current.setWavelength(0));
    await act(async () => {
      await result.current.compute();
    });
    expect(result.current.error).toMatch(/wavelength is required/);
    expect(reflectivityFft).not.toHaveBeenCalled();
  });

  it("computes in XRR mode with the wavelength", async () => {
    vi.mocked(reflectivityFft).mockResolvedValue({
      thicknesses_nm: [50], amplitudes: [10], harmonic_labels: ["Independent"],
      q_range: [0.01, 0.12], preprocess: "logR", fft_magnitude: [1, 2], thickness_axis: [0, 10],
      is_neutron: false, wavelength_a: 1.5406, superlattice: NO_SL,
    });
    const { result } = renderHook(() => useReflectivityFft());

    await act(async () => {
      await result.current.compute();
    });

    expect(reflectivityFft).toHaveBeenCalledWith({
      x: [0.01, 0.05, 0.09, 0.12],
      reflectivity: [1, 0.5, 0.2, 0.1],
      is_neutron: false,
      x_axis: "two_theta_deg",
      wavelength_a: 1.5406,
      x_min: undefined,
      x_max: undefined,
      window: "hann",
      preprocess: "logR",
      max_thickness_nm: 500,
      peak_prominence_threshold: 0.05,
      critical_q: "auto",
    });
    expect(result.current.result?.thicknesses_nm).toEqual([50]);
  });

  it("computes in neutron mode without requiring a wavelength", async () => {
    vi.mocked(reflectivityFft).mockResolvedValue({
      thicknesses_nm: [50], amplitudes: [10], harmonic_labels: ["Independent"],
      q_range: [0.01, 0.12], preprocess: "logR", fft_magnitude: [], thickness_axis: [],
      is_neutron: true, superlattice: NO_SL,
    });
    useApp.setState({ datasets: [{ id: "d1", name: "nr.refl", data: { ...scan, metadata: { x_column_name: "Qz", x_column_unit: "1/Ang" } } }], activeId: "d1" });
    const { result } = renderHook(() => useReflectivityFft());
    act(() => {
      result.current.setIsNeutron(true);
      result.current.setWavelength(0); // irrelevant in neutron mode
    });

    await act(async () => {
      await result.current.compute();
    });

    expect(reflectivityFft).toHaveBeenCalledWith(
      expect.objectContaining({ is_neutron: true, wavelength_a: undefined }),
    );
    expect(result.current.error).toBeNull();
  });

  it("adds the FFT spectrum to the library on toLibrary", async () => {
    vi.mocked(reflectivityFft).mockResolvedValue({
      thicknesses_nm: [50], amplitudes: [10], harmonic_labels: ["Independent"],
      q_range: [0.01, 0.12], preprocess: "logR", fft_magnitude: [1, 2], thickness_axis: [0, 10],
      is_neutron: false, wavelength_a: 1.5406, superlattice: NO_SL,
    });
    const { result } = renderHook(() => useReflectivityFft());
    await act(async () => {
      await result.current.compute();
    });
    act(() => result.current.toLibrary());

    const datasets = useApp.getState().datasets;
    expect(datasets).toHaveLength(2);
    expect(datasets[1].data.time).toEqual([0, 10]);
    expect(datasets[1].data.values).toEqual([[1], [2]]);
  });

  it("names the library sheet's axes and stays on its own spectrum (S19)", async () => {
    vi.mocked(reflectivityFft).mockResolvedValue({
      thicknesses_nm: [50], amplitudes: [10], harmonic_labels: ["Independent"],
      q_range: [0.01, 0.12], preprocess: "logR", fft_magnitude: [1, 2], thickness_axis: [0, 10],
      is_neutron: false, wavelength_a: 1.5406, superlattice: NO_SL,
    });
    const { result } = renderHook(() => useReflectivityFft());
    await act(async () => {
      await result.current.compute();
    });
    act(() => result.current.toLibrary());
    expect(useApp.getState().datasets[1]!.data.metadata).toMatchObject({ x_column_name: "Thickness", x_column_unit: "nm" });
    expect(useApp.getState().activeId).toBe("d1");
    expect(result.current.result?.thicknesses_nm).toEqual([50]);
  });

  it("defaults the Q-input (neutron) box from the file: probe or a reciprocal-length x", () => {
    const meta = (id: string, metadata: Record<string, unknown>) => ({ id, name: id, data: { ...scan, metadata } });
    useApp.setState({
      datasets: [
        meta("nr", { probe: "neutron" }),
        meta("xrrq", { probe: "x-ray", x_column_unit: "1/Ang" }),
        meta("tth", { x_column_name: "2Theta", x_column_unit: "deg" }),
      ],
      activeId: "nr",
    });
    const { result, rerender } = renderHook(() => useReflectivityFft());
    expect(result.current.isNeutron).toBe(true);
    act(() => useApp.setState({ activeId: "tth" }));
    rerender();
    expect(result.current.isNeutron).toBe(false);
    act(() => useApp.setState({ activeId: "xrrq" }));
    rerender();
    expect(result.current.isNeutron).toBe(true);
  });

  it("refuses a Q axis read as 2θ, 2θ read as Q, and an unnamed axis read as 2θ", async () => {
    vi.mocked(reflectivityFft).mockClear();
    const set = (metadata: Record<string, unknown>) =>
      useApp.setState({ datasets: [{ id: "d1", name: "x", data: { ...scan, metadata } }], activeId: "d1" });
    set({ x_column_name: "Qz", x_column_unit: "1/Ang" });
    const a = renderHook(() => useReflectivityFft());
    act(() => a.result.current.setIsNeutron(false));
    await act(async () => { await a.result.current.compute(); });
    expect(a.result.current.error).toMatch(/reads as Q, but the panel is set to 2θ/);
    set({ x_column_name: "2-Theta", x_column_unit: "deg" });
    const b = renderHook(() => useReflectivityFft());
    act(() => b.result.current.setIsNeutron(true));
    await act(async () => { await b.result.current.compute(); });
    expect(b.result.current.error).toMatch(/reads as 2θ in degrees, but the panel is set to Q/);
    set({ x_column_name: "x" });
    const c = renderHook(() => useReflectivityFft());
    await act(async () => { await c.result.current.compute(); });
    expect(c.result.current.error).toMatch(/not recognised as 2θ in degrees/);
    expect(reflectivityFft).not.toHaveBeenCalled();
  });

  it("sends the refraction setting: auto by default, a typed Qc, or off; a bad Qc is refused before any request", async () => {
    vi.mocked(reflectivityFft).mockClear();
    vi.mocked(reflectivityFft).mockResolvedValue({
      thicknesses_nm: [], amplitudes: [], harmonic_labels: [],
      q_range: [0.01, 0.12], preprocess: "logR", fft_magnitude: [], thickness_axis: [],
      is_neutron: false, superlattice: NO_SL,
    });
    const { result } = renderHook(() => useReflectivityFft());
    act(() => result.current.setQcMode("set"));
    await act(async () => { await result.current.compute(); });
    expect(result.current.error).toMatch(/critical edge Qc must be a positive number/);
    expect(reflectivityFft).not.toHaveBeenCalled();
    act(() => result.current.setQcText("0.0201"));
    await act(async () => { await result.current.compute(); });
    expect(vi.mocked(reflectivityFft).mock.calls[0]![0].critical_q).toBe(0.0201);
    act(() => result.current.setQcMode("off"));
    await act(async () => { await result.current.compute(); });
    expect(vi.mocked(reflectivityFft).mock.calls[1]![0].critical_q).toBe("off");
  });

  it("sends Q in nm⁻¹ as Å⁻¹", async () => {
    vi.mocked(reflectivityFft).mockResolvedValue({
      thicknesses_nm: [], amplitudes: [], harmonic_labels: [],
      q_range: [0.01, 0.12], preprocess: "logR", fft_magnitude: [], thickness_axis: [],
      is_neutron: true, superlattice: NO_SL,
    });
    const nm = { ...scan, time: scan.time.map((q) => q * 10), metadata: { x_column_unit: "nm⁻¹" } };
    useApp.setState({ datasets: [{ id: "nm", name: "nm.ort", data: nm }], activeId: "nm" });
    const { result } = renderHook(() => useReflectivityFft());
    expect(result.current.isNeutron).toBe(true);
    act(() => result.current.setXMax(1.0)); // the user's window is in the file's unit
    await act(async () => {
      await result.current.compute();
    });
    const body = vi.mocked(reflectivityFft).mock.calls[0][0];
    body.x.forEach((q, i) => expect(q).toBeCloseTo(scan.time[i], 12));
    expect(body.x_max).toBeCloseTo(0.1, 12);
  });

  it("surfaces the API's error message", async () => {
    vi.mocked(reflectivityFft).mockRejectedValue(new Error("too few points"));
    const { result } = renderHook(() => useReflectivityFft());
    await act(async () => {
      await result.current.compute();
    });
    expect(result.current.error).toBe("too few points");
    expect(result.current.result).toBeNull();
  });
});
