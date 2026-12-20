import { fireEvent, render, screen } from "@testing-library/react";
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
  await screen.findByText("→ Library");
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

describe("Reflectivity FFT: the film thickness claim", () => {
  const film = { claim: "interface_distance" as const, film_thickness_nm: null, strongest_peak_nm: 50, cut_fractions: [1, 0.85, 0.7],
    cut_tops_nm: [50, 55, 62], spread_fraction: 0.23, n_peaks: 3, reasons: ["the peak moves when the top of the Q range is cut"],
    message: "The strongest peak, 50 nm, is the distance between two interfaces. It may be only part of the film." };

  it("names the strongest peak a distance between two interfaces, in the table and in a note", async () => {
    await compute({ ...base, film_thickness: film });
    expect((await screen.findByTestId("refl-fft-film-claim")).textContent).toContain("may be only part of the film");
    expect(screen.getByText("Interface distance")).toBeInTheDocument();
  });

  it("says nothing extra for one film that holds under the Q cut", async () => {
    await compute({ ...base, harmonic_labels: ["Film"], film_thickness: { ...film, claim: "one_film", film_thickness_nm: 50, message: null } });
    await screen.findByText("Film");
    expect(screen.queryByTestId("refl-fft-film-claim")).toBeNull();
    expect(screen.queryByText("Interface distance")).toBeNull();
  });
});
