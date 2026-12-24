import { fireEvent, render, screen } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";

import { electricalConductivity, electricalHall, electricalResistivity, electricalHallSweep, electricalVanDerPauw } from "../../../lib/api/electrical";
import ElectricalTab from "./ElectricalTab";


vi.mock("../../../lib/api/electrical", () => ({
  electricalHallSweep: vi.fn(),
  electricalVanDerPauw: vi.fn(),
  electricalResistivity: vi.fn(),
  electricalSheetResistance: vi.fn(),
  electricalConductivity: vi.fn(),
  electricalMobility: vi.fn(),
  electricalCurrentDensity: vi.fn(),
  electricalHall: vi.fn(),
}));

beforeEach(() => {
  vi.clearAllMocks();
});

describe("ElectricalTab", () => {
  it("computes resistivity from sheet resistance and thickness", async () => {
    vi.mocked(electricalResistivity).mockResolvedValue({ rho: 0.01 });
    render(<ElectricalTab />);

    fireEvent.click(screen.getByText("Rs → ρ"));
    expect(await screen.findByText(/ρ = .* Ω·cm/)).toBeInTheDocument();
    // t default 10 nm -> 1e-6 cm; Rs default 100.
    expect(electricalResistivity).toHaveBeenCalledWith(100, 10 * 1e-7);
  });

  it("computes conductivity", async () => {
    vi.mocked(electricalConductivity).mockResolvedValue({ sigma: 1000 });
    render(<ElectricalTab />);

    fireEvent.click(screen.getAllByText("=")[0]);
    expect(await screen.findByText(/σ = .* S\/cm/)).toBeInTheDocument();
  });

  it("shows carrier type from the Hall result", async () => {
    vi.mocked(electricalHall).mockResolvedValue({
      r_h: -1e-5,
      carrier_density: 6.24e23,
      carrier_type: "electron",
    });
    render(<ElectricalTab />);

    const buttons = screen.getAllByText("=");
    fireEvent.click(buttons[buttons.length - 1]);
    expect(await screen.findByText(/electron-type/)).toBeInTheDocument();
  });

  it("surfaces API errors", async () => {
    vi.mocked(electricalConductivity).mockRejectedValue(new Error("rho must be positive"));
    render(<ElectricalTab />);

    fireEvent.click(screen.getAllByText("=")[0]);
    expect(await screen.findByText("rho must be positive")).toBeInTheDocument();
  });

  // The sweep is sent with the route's default field_unit "T"; for Oe data R_H and mobility come
  // out 1e4 too small and n 1e4 too large, so the card has to say which units it reads.
  it("states the Hall sweep's field and resistance units", () => {
    render(<ElectricalTab />);
    expect(screen.getByText(/Paste field \(T\) \+ Hall-resistance \(Ω\) columns/)).toBeInTheDocument();
  });

  // hall_analysis with no thickness: r_h / mobility / carrier_density are NaN -> JSON null,
  // and n_s = 1e-4 / (e·|slope|) = 3.12e15 cm⁻² for slope 2e-1 Ω/T.
  it("shows the sheet density and a dash for R_H when no thickness was given", async () => {
    vi.mocked(electricalHallSweep).mockResolvedValue({
      r_h: null as unknown as number,
      carrier_density: null as unknown as number,
      carrier_type: "hole",
      mobility: null as unknown as number,
      sheet_density: 3.12e15,
      fit_r2: 1,
    });
    render(<ElectricalTab />);
    fireEvent.change(screen.getByLabelText("Hall sweep thickness"), { target: { value: "" } });
    fireEvent.change(screen.getByLabelText("Hall sweep H, R_xy data"), { target: { value: "0, 0\n1, 0.2" } });
    fireEvent.click(screen.getByText("Fit"));
    expect(await screen.findByText(/R_H = — cm³\/C · n = — cm⁻³ · n_s = 3\.120*e\+15 cm⁻²/)).toBeInTheDocument();
  });

  it("fits a Hall sweep from pasted H, R_xy data", async () => {
    vi.mocked(electricalHallSweep).mockResolvedValue({
      r_h: 2.0,
      carrier_density: 3.12e18,
      carrier_type: "hole",
      mobility: NaN,
      fit_r2: 1.0,
    });
    render(<ElectricalTab />);

    fireEvent.change(screen.getByLabelText("Hall sweep H, R_xy data"), {
      target: { value: "0, 0.5\n1, 2.5\n2, 4.5" },
    });
    fireEvent.click(screen.getByText("Fit"));

    expect(await screen.findByText(/hole-type/)).toBeInTheDocument();
    // t defaults to 100 nm -> 1e-5 cm.
    const call = vi.mocked(electricalHallSweep).mock.calls[0][0];
    expect(call.field).toEqual([0, 1, 2]);
    expect(call.hall_resistance).toEqual([0.5, 2.5, 4.5]);
    expect(call.thickness).toBeCloseTo(1e-5, 12);
  });

  it("shows mobility in the Hall sweep result when sigma is supplied", async () => {
    vi.mocked(electricalHallSweep).mockResolvedValue({
      r_h: 2.0,
      carrier_density: 3.12e18,
      carrier_type: "hole",
      mobility: 12.5,
      fit_r2: 1.0,
    });
    render(<ElectricalTab />);

    fireEvent.change(screen.getByLabelText("Hall sweep H, R_xy data"), {
      target: { value: "0, 0.5\n1, 2.5\n2, 4.5" },
    });
    fireEvent.change(screen.getByLabelText("Hall sweep sigma"), { target: { value: "1000" } });
    fireEvent.click(screen.getByText("Fit"));

    expect(await screen.findByText(/µ = .* cm²\/\(V·s\)/)).toBeInTheDocument();
    const call = vi.mocked(electricalHallSweep).mock.calls[0][0];
    expect(call.sigma).toBe(1000);
  });

  it("rejects a Hall sweep with fewer than 2 pasted rows", async () => {
    render(<ElectricalTab />);
    fireEvent.change(screen.getByLabelText("Hall sweep H, R_xy data"), {
      target: { value: "0, 0.5" },
    });
    fireEvent.click(screen.getByText("Fit"));
    expect(await screen.findByText(/at least 2/)).toBeInTheDocument();
    expect(electricalHallSweep).not.toHaveBeenCalled();
  });

  it("editing an input invalidates the displayed result (provenance contract)", async () => {
    vi.mocked(electricalResistivity).mockResolvedValue({ rho: 0.01 });
    render(<ElectricalTab />);

    fireEvent.click(screen.getByText("Rs → ρ"));
    const line = await screen.findByText(/ρ = .* Ω·cm/);
    expect(line).toBeInTheDocument();

    // Edit the card's own "Rs" field — the result no longer matches the inputs.
    fireEvent.change(screen.getByLabelText("Rs"), { target: { value: "200" } });
    expect(screen.queryByText(/ρ = .* Ω·cm/)).not.toBeInTheDocument();
  });

  it("computes van der Pauw sheet resistance", async () => {
    vi.mocked(electricalVanDerPauw).mockResolvedValue({ Rs: 4.53236, Ra: 1.0, Rb: 1.0 });
    render(<ElectricalTab />);

    fireEvent.click(screen.getByText("Calculate"));
    expect(await screen.findByText(/Rs = .* Ω\/sq/)).toBeInTheDocument();
    expect(electricalVanDerPauw).toHaveBeenCalledWith(1, 1, undefined);
  });
});
