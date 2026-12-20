import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";

import { reflectivityFft } from "../../../lib/api/reductions";
import type { ReflectivityFftResult } from "../../../lib/reductionTypes";
import type { DataStruct } from "../../../lib/types";
import { useApp } from "../../../store/useApp";
import ReflectivityFftSection from "./ReflectivityFftSection";

vi.mock("../../../lib/api/reductions", () => ({ reflectivityFft: vi.fn() }));

const scan: DataStruct = {
  time: [0.01, 0.05, 0.09, 0.12],
  values: [[1], [0.5], [0.2], [0.1]],
  labels: ["R"],
  units: [""],
  metadata: { x_column_name: "2-Theta", x_column_unit: "deg" },
};

const base: ReflectivityFftResult = {
  thicknesses_nm: [50], amplitudes: [10], harmonic_labels: [""], q_range: [0.01, 0.12],
  preprocess: "logR", fft_magnitude: [1, 2], thickness_axis: [0, 10], is_neutron: false, wavelength_a: 1.5406,
  superlattice: {
    detected: false, bilayer_period_nm: null, total_thickness_nm: null, n_repeats: null,
    sublayer_a_nm: null, sublayer_b_nm: null, suppressed_orders: [],
  },
};

beforeEach(() => {
  vi.clearAllMocks();
  useApp.setState({ datasets: [{ id: "d1", name: "xrr.dat", data: scan }], activeId: "d1", status: "" });
});

async function compute(result: ReflectivityFftResult) {
  vi.mocked(reflectivityFft).mockResolvedValue(result);
  render(<ReflectivityFftSection />);
  fireEvent.click(screen.getByRole("button", { name: "Compute" }));
  await waitFor(() => expect(reflectivityFft).toHaveBeenCalled());
}

describe("Reflectivity FFT: peaks at noise level", () => {
  it("says how many peaks were left out of the list, and where they were", async () => {
    await compute({
      ...base,
      noise_level_factor: 5,
      unsupported_peaks: [{ thickness_nm: 25.4, level_over_noise: 3 }, { thickness_nm: 37, level_over_noise: 2 }],
    });
    const note = await screen.findByTestId("refl-fft-noise-peaks");
    expect(note.textContent).toMatch(/2 more peak\(s\) left out of the list: under 5× the spectrum's median level/);
    expect(note.textContent).toContain("25.4 nm");
    expect(note.textContent).toContain("37 nm");
  });

  it("shows no note when nothing was left out", async () => {
    await compute({ ...base, unsupported_peaks: [], noise_level_factor: 5 });
    await screen.findByText("50");
    expect(screen.queryByTestId("refl-fft-noise-peaks")).toBeNull();
  });
});
