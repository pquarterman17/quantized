// Film stack tab (plan G4): builds the request from the layer rows, shows the
// per-layer strain table, adds layers from reference phases, reorders and
// removes layers, and clears a stale result on any edit.

import { fireEvent, render, screen } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";

import { evaluateStack, type StackResult } from "../../../../lib/api/filmStack";
import { sldFromFormula } from "../../../../lib/api/sld";
import { getPhases } from "../../../../lib/api/reference";
import { useApp } from "../../../../store/useApp";
import { useToasts } from "../../../../store/toasts";
import { resetPhaseCacheForTests } from "../../structures/PhasePresetPicker";
import FilmStackTab from "./FilmStackTab";
import { parseHL } from "./useFilmStack";

vi.mock("../../../../lib/api/filmStack", () => ({ evaluateStack: vi.fn() }));
vi.mock("../../../../lib/api/sld", () => ({ sldFromFormula: vi.fn() }));
vi.mock("../../../../lib/api/reference", () => ({ getPhases: vi.fn() }));

const RESULT: StackResult = {
  layers: [
    {
      name: "LSMO", template_a: 3.905, mismatch_pct: -0.7426, h_c_nm: 50.4, h_c_kind: "finite",
      thickness_nm: 20, state: "coherent", in_plane_a: 3.905, eps_parallel: 0.00748, eps_perp: -0.00737,
      c_relaxed: 3.876, c_strained: 3.8474, two_theta_00l: [23.099, 47.209, null, null],
      eps_thermal: 0.000337, eps_parallel_total: 0.00782,
      rsm: { qx: 1.609, qz: 4.8993, two_theta: 78.4248, tilt: 18.1812, omega_gi: 21.0312, omega_ge: 57.3936 },
    },
  ],
  warnings: ["BTO: 100 nm exceeds h_c (13.6 nm); treated as fully relaxed"],
  substrate_rsm: { qx: 1.609, qz: 4.827, two_theta: 77.187, tilt: 18.4349, omega_gi: 20.1585, omega_ge: 57.0284 },
  rsm_reflection: [1, 3],
};

beforeEach(() => {
  vi.clearAllMocks();
  resetPhaseCacheForTests();
  vi.mocked(getPhases).mockResolvedValue({
    phases: [{
      name: "BaTiO3", formula: "BaTiO3", a: 3.9945, b: 3.9945, c: 4.0335, alpha: 90, beta: 90, gamma: 90,
      centering: "P", system: "tetragonal", category: "perovskite", icsd: 0, basis: [],
    }],
  });
});

describe("FilmStackTab", () => {
  it("sends the default LSMO-on-STO stack and shows the strain table", async () => {
    vi.mocked(evaluateStack).mockResolvedValue(RESULT);
    render(<FilmStackTab />);
    fireEvent.click(screen.getByText("Evaluate stack"));

    expect(await screen.findByText("1 layers: 1 coherent, 0 relaxed")).toBeInTheDocument();
    expect(evaluateStack).toHaveBeenCalledWith({
      substrate: { a: 3.905, cte: 11 },
      layers: [{ name: "LSMO", a: 3.876, thickness: 20, nu: 0.33, cte: 11.5 }],
      growth_temperature: 973,
      room_temperature: 300,
      wavelength: 1.5406,
      max_order: 4,
      rsm_reflection: [1, 3],
    });
    const table = screen.getByRole("table", { name: "stack results" });
    expect(table.textContent).toContain("coherent");
    expect(table.textContent).toContain("+0.748 %");
    expect(table.textContent).toContain("23.099, 47.209, –, –");
    expect(screen.getByRole("note")).toHaveTextContent(/BTO: 100 nm exceeds h_c/);
    const rsm = screen.getByRole("table", { name: "predicted rsm peaks" });
    expect(screen.getByText("Predicted RSM peaks, (1 0 3)")).toBeInTheDocument();
    expect(rsm.textContent).toContain("substrate");
    expect(rsm.textContent).toContain("77.187");
  });

  it("skips the RSM prediction when the reflection is blank", async () => {
    vi.mocked(evaluateStack).mockResolvedValue({ ...RESULT, substrate_rsm: null, rsm_reflection: null });
    render(<FilmStackTab />);
    fireEvent.change(screen.getByLabelText("RSM reflection"), { target: { value: "" } });
    fireEvent.click(screen.getByText("Evaluate stack"));
    await screen.findByRole("table", { name: "stack results" });
    expect(vi.mocked(evaluateStack).mock.calls[0][0]).not.toHaveProperty("rsm_reflection");
    expect(screen.queryByRole("table", { name: "predicted rsm peaks" })).not.toBeInTheDocument();
  });

  it("adds a layer from a phase (with its c), reorders and removes layers", async () => {
    render(<FilmStackTab />);
    await screen.findByRole("option", { name: /BaTiO3/ });
    fireEvent.change(screen.getByLabelText("add layer from phase"), { target: { value: "BaTiO3" } });
    expect(screen.getByLabelText("layer 2 name")).toHaveValue("BaTiO3");
    expect(screen.getByLabelText("layer 2 c")).toHaveValue("4.0335");

    fireEvent.click(screen.getByLabelText("move layer 2 down"));
    expect(screen.getByLabelText("layer 1 name")).toHaveValue("BaTiO3");
    fireEvent.click(screen.getByLabelText("remove layer 1"));
    expect(screen.getByLabelText("layer 1 name")).toHaveValue("LSMO");
    expect(screen.queryByLabelText("layer 2 name")).not.toBeInTheDocument();
  });

  it("names a bad field and never calls the API", async () => {
    render(<FilmStackTab />);
    fireEvent.change(screen.getByLabelText("layer 1 a"), { target: { value: "" } });
    fireEvent.click(screen.getByText("Evaluate stack"));
    expect(await screen.findByText(/LSMO a: enter a number/)).toBeInTheDocument();
    expect(evaluateStack).not.toHaveBeenCalled();
  });

  it("clears the result when any input changes", async () => {
    vi.mocked(evaluateStack).mockResolvedValue(RESULT);
    render(<FilmStackTab />);
    fireEvent.click(screen.getByText("Evaluate stack"));
    await screen.findByRole("table", { name: "stack results" });
    fireEvent.change(screen.getByLabelText("layer 1 thickness"), { target: { value: "60" } });
    expect(screen.queryByRole("table", { name: "stack results" })).not.toBeInTheDocument();
  });
});

describe("FilmStackTab -> Reflectivity", () => {
  beforeEach(() => {
    useApp.setState({ stageTab: "plot", reflectivitySeed: null });
    useToasts.setState({ toasts: [] });
    window.history.pushState({}, "", "/");
  });

  it("seeds a new model from the stack (nm to Å, computed SLD only where formula + density exist)", async () => {
    vi.mocked(sldFromFormula).mockResolvedValue({
      formula: "SrTiO3", molar_mass: 1, number_density: 1,
      neutron: { wavelength: 1, sld_real: 3.5, sld_imag: 0, penetration: 0, qc: 0 },
      xray: { wavelength: 1.5406, sld_real: 40, sld_imag: 1, penetration: 0, qc: 0 },
    });
    render(<FilmStackTab />);
    fireEvent.change(screen.getByLabelText("substrate formula"), { target: { value: "SrTiO3" } });
    fireEvent.change(screen.getByLabelText("substrate density"), { target: { value: "5.12" } });
    fireEvent.click(screen.getByText("→ Reflectivity"));
    await vi.waitFor(() => expect(useApp.getState().stageTab).toBe("reflectometry"));
    const seed = useApp.getState().reflectivitySeed;
    expect(seed?.stack?.map((l) => [l.name, l.thicknessA])).toEqual([["LSMO", 200], ["substrate", null]]);
    expect(seed?.stack?.[0].sld.xray).toBeNull(); // LSMO has no formula + density
    expect(seed?.stack?.[1].sld.xray).toBeCloseTo(40e-6, 15);
    expect(sldFromFormula).toHaveBeenCalledTimes(1);
  });

  it("opens nothing and says why when a thickness is missing", async () => {
    render(<FilmStackTab />);
    fireEvent.change(screen.getByLabelText("layer 1 thickness"), { target: { value: "" } });
    fireEvent.click(screen.getByText("→ Reflectivity"));
    await vi.waitFor(() => expect(useToasts.getState().toasts).toHaveLength(1));
    expect(useToasts.getState().toasts[0].msg).toMatch(/LSMO thickness: enter a number above 0 nm/);
    expect(useApp.getState().stageTab).not.toBe("reflectometry");
    expect(useApp.getState().reflectivitySeed).toBeNull();
  });

  it("no-ops with a toast in calc-only mode", async () => {
    window.history.pushState({}, "", "/?view=calc");
    render(<FilmStackTab />);
    fireEvent.click(screen.getByText("→ Reflectivity"));
    await vi.waitFor(() => expect(useToasts.getState().toasts).toHaveLength(1));
    expect(useApp.getState().reflectivitySeed).toBeNull();
  });
});

describe("parseHL", () => {
  it("parses H L and refuses L < 1 or junk", () => {
    expect(parseHL("1 3")).toEqual([1, 3]);
    expect(parseHL("-1,2")).toEqual([-1, 2]);
    expect(() => parseHL("1 0")).toThrow(/L ≥ 1/);
    expect(() => parseHL("1 -3")).toThrow(/L ≥ 1/);
    expect(() => parseHL("1")).toThrow(/H L/);
  });
});
