import { fireEvent, render, screen } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";

import {
  thinFilmDepositionRate,
  thinFilmKiessig,
  thinFilmProjectedRange,
  thinFilmSauerbrey,
  thinFilmScherrer,
  thinFilmStoneyStress,
  thinFilmThermalMismatch,
} from "../../../lib/api/thinFilm";
import ThinFilmTab from "./ThinFilmTab";


vi.mock("../../../lib/api/thinFilm", () => ({
  thinFilmSauerbrey: vi.fn(),
  thinFilmDepositionRate: vi.fn(),
  thinFilmSputterRate: vi.fn(),
  thinFilmDiffusionLength: vi.fn(),
  thinFilmDoseFromCurrent: vi.fn(),
  thinFilmDoseToConcentration: vi.fn(),
  thinFilmKiessig: vi.fn(),
  thinFilmMultilayerThermal: vi.fn(),
  thinFilmProjectedRange: vi.fn(),
  thinFilmStoneyStress: vi.fn(),
  thinFilmThermalMismatch: vi.fn(),
  thinFilmScherrer: vi.fn(),
}));

beforeEach(() => {
  vi.clearAllMocks();
});

describe("ThinFilmTab", () => {
  it("computes the deposition rate from the default 1000 Å / 60 s inputs", async () => {
    vi.mocked(thinFilmDepositionRate).mockResolvedValue({ rate: 16.6667, rate_nm_per_min: 100 });
    render(<ThinFilmTab />);

    fireEvent.click(screen.getAllByText("Calculate")[0]);
    expect(await screen.findByText(/rate = .* Å\/s · .* nm\/min/)).toBeInTheDocument();
    expect(thinFilmDepositionRate).toHaveBeenCalledWith(1000, 60);
  });

  it("reports the Stoney stress in MPa and GPa", async () => {
    vi.mocked(thinFilmStoneyStress).mockResolvedValue({
      stress: 7.5231e9,
      stress_MPa: 7523.15,
      stress_GPa: 7.5231,
    });
    render(<ThinFilmTab />);

    fireEvent.click(screen.getAllByText("Calculate")[8]);
    expect(await screen.findByText(/σ = .* MPa · .* GPa/)).toBeInTheDocument();
    expect(thinFilmStoneyStress).toHaveBeenCalledWith(130e9, 0.28, 500e-6, 100e-9, 10);
  });

  it("shows the Kiessig thickness without a refraction correction (Qc NaN)", async () => {
    vi.mocked(thinFilmKiessig).mockResolvedValue({
      thickness: 100.05,
      thickness_nm: 10.005,
      Qc: NaN,
      thickness_raw: 100.05,
    });
    render(<ThinFilmTab />);

    fireEvent.click(screen.getAllByText("Calculate")[5]);
    const out = await screen.findByText(/t = .* Å · .* nm/);
    expect(out).toBeInTheDocument();
    expect(out.textContent).not.toMatch(/Qc/);
    // SLD field is blank by default -> undefined passed through.
    expect(thinFilmKiessig).toHaveBeenCalledWith(0.0628, undefined);
  });

  it("says when a supplied SLD did not correct the Kiessig thickness", async () => {
    vi.mocked(thinFilmKiessig).mockResolvedValue({
      thickness: 125.66,
      thickness_nm: 12.566,
      Qc: NaN,
      thickness_raw: 125.66,
      note: "No refraction correction applied",
    });
    render(<ThinFilmTab />);

    fireEvent.click(screen.getAllByText("Calculate")[5]);
    expect(await screen.findByText(/no refraction correction/)).toBeInTheDocument();
  });

  it("sends Q1, Q2 and Δm instead of ΔQ and shows the refraction correction", async () => {
    vi.mocked(thinFilmKiessig).mockResolvedValue({
      thickness: 100,
      thickness_nm: 10,
      Qc: 0.03,
      thickness_raw: 104,
      correction: -4,
      correction_percent: -3.85,
      note: "",
    });
    render(<ThinFilmTab />);

    fireEvent.change(screen.getByLabelText("SLD"), { target: { value: "1.8e-5" } });
    fireEvent.change(screen.getByLabelText("Q1"), { target: { value: "0.1" } });
    fireEvent.change(screen.getByLabelText("Q2"), { target: { value: "0.22" } });
    fireEvent.change(screen.getByLabelText("Δm"), { target: { value: "2" } });
    expect(screen.getByText(/ΔQ is not used/)).toBeInTheDocument();
    fireEvent.click(screen.getAllByText("Calculate")[5]);

    const out = await screen.findByText(/refraction-corrected/);
    expect(out.textContent).toBe(
      "t = 100 Å · 10 nm (refraction-corrected; uncorrected 104 Å, correction -4 Å = -3.85 %)",
    );
    expect(thinFilmKiessig).toHaveBeenCalledWith(undefined, 1.8e-5, undefined, {
      q1: 0.1,
      q2: 0.22,
      deltaM: 2,
    });

    fireEvent.change(screen.getByLabelText("Q2"), { target: { value: "0.23" } });
    expect(screen.queryByText(/refraction-corrected/)).not.toBeInTheDocument();
  });

  it("passes ion / target symbols to the projected-range call", async () => {
    vi.mocked(thinFilmProjectedRange).mockResolvedValue({
      Rp: 120.5,
      deltaRp: 35.2,
      inRange: true,
      warning: "Approximate (±20-30%). Use SRIM for precise work.",
    });
    render(<ThinFilmTab />);

    fireEvent.click(screen.getAllByText("Calculate")[7]);
    expect(await screen.findByText(/Rp = .* nm · ΔRp = .* nm/)).toBeInTheDocument();
    expect(thinFilmProjectedRange).toHaveBeenCalledWith("Ar", "Si", 100);
  });

  it("shows the projected-range warning beside the number", async () => {
    vi.mocked(thinFilmProjectedRange).mockResolvedValue({
      Rp: 122.8,
      deltaRp: 15,
      inRange: false,
      warning: "OUT OF RANGE (ion lighter than boron): may be wrong by several times or more. Use SRIM.",
    });
    render(<ThinFilmTab />);

    fireEvent.click(screen.getAllByText("Calculate")[7]);
    expect(await screen.findByText(/Rp = .* nm.*OUT OF RANGE \(ion lighter than boron\)/)).toBeInTheDocument();
  });

  it("omits the stress term when no film modulus is supplied", async () => {
    vi.mocked(thinFilmThermalMismatch).mockResolvedValue({
      strain: -0.007,
      stress_MPa: null as unknown as number, // NaN serializes as null
      description: "compressive",
    });
    render(<ThinFilmTab />);

    fireEvent.click(screen.getAllByText("Calculate")[9]);
    const out = await screen.findByText(/ε = .* \(compressive\)/);
    expect(out).toBeInTheDocument();
    expect(out.textContent).not.toMatch(/σ/);
    // E field blank by default -> undefined; nu defaults to 0.3.
    expect(thinFilmThermalMismatch).toHaveBeenCalledWith(17e-6, 3e-6, -500, undefined, 0.3);
  });

  it("surfaces API errors", async () => {
    vi.mocked(thinFilmDepositionRate).mockRejectedValue(new Error("thickness and time must be positive"));
    render(<ThinFilmTab />);

    fireEvent.click(screen.getAllByText("Calculate")[0]);
    expect(await screen.findByText("thickness and time must be positive")).toBeInTheDocument();
  });

  it("editing an input invalidates the displayed deposition-rate result (provenance contract, GrowthCards)", async () => {
    vi.mocked(thinFilmDepositionRate).mockResolvedValue({ rate: 16.6667, rate_nm_per_min: 100 });
    render(<ThinFilmTab />);

    fireEvent.click(screen.getAllByText("Calculate")[0]);
    const line = await screen.findByText(/rate = .* Å\/s · .* nm\/min/);
    expect(line).toBeInTheDocument();

    // Edit the card's own "t" field — the result no longer matches the inputs.
    fireEvent.change(screen.getAllByLabelText("t")[0], { target: { value: "2000" } });
    expect(screen.queryByText(/rate = .* Å\/s · .* nm\/min/)).not.toBeInTheDocument();
  });

  it("editing an input invalidates the displayed Stoney-stress result (provenance contract, FilmCards)", async () => {
    vi.mocked(thinFilmStoneyStress).mockResolvedValue({
      stress: 7.5231e9,
      stress_MPa: 7523.15,
      stress_GPa: 7.5231,
    });
    render(<ThinFilmTab />);

    fireEvent.click(screen.getAllByText("Calculate")[8]);
    const line = await screen.findByText(/σ = .* MPa · .* GPa/);
    expect(line).toBeInTheDocument();

    // Edit the card's own "R" field — the result no longer matches the inputs.
    fireEvent.change(screen.getAllByLabelText("R")[0], { target: { value: "20" } });
    expect(screen.queryByText(/σ = .* MPa · .* GPa/)).not.toBeInTheDocument();
  });

  it("computes the Sauerbrey areal mass and sensitivity factor", async () => {
    vi.mocked(thinFilmSauerbrey).mockResolvedValue({
      areal_mass: 1.7668e-7,
      areal_mass_ng_cm2: 176.68,
      Cf: 5.66e7,
      Cf_hz_cm2_ug: 56.6,
    });
    render(<ThinFilmTab />);

    fireEvent.click(screen.getAllByText("Calculate")[10]);
    expect(await screen.findByText(/Δm\/A = .* ng\/cm² · Cf = .* Hz·cm²\/µg/)).toBeInTheDocument();
    expect(thinFilmSauerbrey).toHaveBeenCalledWith(-10, 5e6, undefined, undefined);
  });

  it("computes Scherrer grain size from the MATLAB card defaults", async () => {
    vi.mocked(thinFilmScherrer).mockResolvedValue({ D: 165.674, D_nm: 16.5674, K: 0.9 });
    render(<ThinFilmTab />);

    fireEvent.click(screen.getAllByText("Calculate")[11]);
    expect(await screen.findByText(/D = .* Å · .* nm/)).toBeInTheDocument();
    expect(thinFilmScherrer).toHaveBeenCalledWith(0.5, 1.5406, 33);
  });
});
