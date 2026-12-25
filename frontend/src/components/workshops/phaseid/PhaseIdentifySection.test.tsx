// The identification window: which request it makes, what it says about the answer, when it
// refuses, and what a click on a candidate or on Accept writes to the project.

import { act, fireEvent, render, screen, within } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";

import { findXrdPeaks } from "../../../lib/api/peaks";
import { xrdMatch } from "../../../lib/api/reductions";
import { uploadStructure } from "../../../lib/api/structures";
import { getSubstrates } from "../../../lib/api/substrates";
import { openFilePicker } from "../../../lib/openFilePicker";
import type { XrdMatchResult } from "../../../lib/xrdMatch";
import { useCrystalStructures } from "../../../store/crystalStructures";
import { useApp } from "../../../store/useApp";
import PhaseIdentifySection from "./PhaseIdentifySection";
import { answerOf, candidate, META, openPattern, phase, scan } from "./phaseIdTestkit";

vi.mock("../../../lib/api/reductions", () => ({ xrdMatch: vi.fn() }));
vi.mock("../../../lib/api/peaks", async (load) => ({ ...(await load<object>()), findXrdPeaks: vi.fn() }));
vi.mock("../../../lib/api/structures", () => ({ uploadStructure: vi.fn() }));
vi.mock("../../../lib/api/substrates", async (load) => ({ ...(await load<object>()), getSubstrates: vi.fn() }));
vi.mock("../../../lib/openFilePicker", async (load) => ({ ...(await load<object>()), openFilePicker: vi.fn() }));

const button = (name: string | RegExp) => screen.getByRole("button", { name });
const identify = () => fireEvent.click(button("Identify phases"));
const typePeaks = (text: string) => {
  fireEvent.change(screen.getByLabelText("Peaks from"), { target: { value: "typed" } });
  fireEvent.change(screen.getByLabelText("Peak positions (° 2θ)"), { target: { value: text } });
};
const lastBody = () => vi.mocked(xrdMatch).mock.calls.at(-1)![0];

beforeEach(() => {
  vi.clearAllMocks();
  openPattern();
  useCrystalStructures.setState({ presets: [] });
  vi.mocked(xrdMatch).mockResolvedValue(answerOf());
  vi.mocked(getSubstrates).mockResolvedValue({ substrates: [
    { name: "SrTiO3(100)", latticeType: "cubic" }, { name: "SiO2/Si", latticeType: "amorphous" },
  ] as never });
});

describe("the answer", () => {
  it("names the phase, how sure it is, and what stays unexplained", async () => {
    render(<PhaseIdentifySection />);
    typePeaks("42.9, 62.35, 33.3");
    identify();
    const card = await screen.findByRole("region", { name: "Phase 1: MgO" });
    expect(card).toHaveTextContent("Supported");
    expect(card).toHaveTextContent("2 of 3 peaks · 2 of 3 strong lines · FOM 0.95");
    expect(screen.getByTestId("phase-id-unexplained")).toHaveTextContent("Unexplained: 33.30°");
    expect(screen.getByTestId("phase-id-summary")).toHaveTextContent("3 peaks against 52 phases in 20.0–80.0°");
    expect(lastBody()).toMatchObject({ peaks: [42.9, 62.35, 33.3], wavelength: 1.5406, two_theta_min: 20, two_theta_max: 80 });
  });

  it("expands a candidate to its matched lines and the strong lines not seen", async () => {
    render(<PhaseIdentifySection />);
    typePeaks("42.9, 62.35");
    identify();
    const table = await screen.findByRole("table", { name: "candidate phases" });
    const row = within(table).getByRole("button", { name: /NiO/, expanded: false });
    fireEvent.click(row);
    expect(row).toHaveAttribute("aria-expanded", "true");
    const lines = within(table).getByRole("table", { name: "matched lines of NiO" });
    expect(within(lines).getAllByRole("row")[1]).toHaveTextContent("(200)42.900−0.020100100");
    expect(table).toHaveTextContent("Strong lines not seen: (222) at 78.60°");
  });

  it("says a match is ambiguous and with what", async () => {
    vi.mocked(xrdMatch).mockResolvedValue(answerOf({ phases: [phase("PbTiO3", {
      orientation: "(001)", confidence: "ambiguous", alternatives: ["LaB6 (standard)", "BaTiO3"], reasons: ["Orders of (001) only."],
    })] }));
    render(<PhaseIdentifySection />);
    typePeaks("21, 43");
    identify();
    const card = await screen.findByRole("region", { name: "Phase 1: PbTiO3, (001) planes only" });
    expect(card).toHaveTextContent("Ambiguous");
    expect(card).toHaveTextContent("Could also be LaB6 (standard) or BaTiO3");
  });

  it("names a second copy of the same structure", async () => {
    vi.mocked(xrdMatch).mockResolvedValue(answerOf({ phases: [phase("SrTiO3", { duplicates: ["my.cif"] })] }));
    render(<PhaseIdentifySection />);
    typePeaks("22.75, 32.4");
    identify();
    const card = await screen.findByRole("region", { name: "Phase 1: SrTiO3" });
    expect(card).toHaveTextContent("Same structure as my.cif.");
  });

  it("does not name a phase from one peak", async () => {
    vi.mocked(xrdMatch).mockResolvedValue(answerOf({ phases: [], n_peaks: 1, n_candidates: 4 }));
    render(<PhaseIdentifySection />);
    typePeaks("44.67");
    identify();
    expect(await screen.findByTestId("phase-id-none")).toHaveTextContent("One peak cannot identify a phase: 4 candidates have a line there.");
    expect(xrdMatch).toHaveBeenCalledTimes(1); // no second, wider search
    expect(screen.queryByRole("button", { name: "Accept" })).toBeNull();
  });

  it("says when phases would fit at twice the tolerance", async () => {
    vi.mocked(xrdMatch).mockResolvedValueOnce(answerOf({ phases: [] })).mockResolvedValueOnce(answerOf({ phases: [phase("Iron (FCC)")] }));
    render(<PhaseIdentifySection />);
    typePeaks("42.9, 62.35");
    identify();
    expect(await screen.findByTestId("phase-id-none")).toHaveTextContent("No phase fits within ±0.2°. Within ±0.4° Iron (FCC) would");
  });

  it("lists the peaks that were set aside and why", async () => {
    vi.mocked(xrdMatch).mockResolvedValue(answerOf({ excluded: [{ index: 0, two_theta: 46.47, reason: "substrate SrTiO3 (200)" }] }));
    render(<PhaseIdentifySection />);
    typePeaks("46.47, 42.9, 62.35");
    fireEvent.change(await screen.findByLabelText("Substrate"), { target: { value: "" } });
    await screen.findByRole("option", { name: "SrTiO3(100)" });
    expect(screen.queryByRole("option", { name: "SiO2/Si" })).toBeNull(); // amorphous: no lines
    fireEvent.change(screen.getByLabelText("Substrate"), { target: { value: "SrTiO3(100)" } });
    identify();
    expect(await screen.findByTestId("phase-id-excluded")).toHaveTextContent("46.47°: substrate SrTiO3 (200)");
    expect(lastBody().substrates).toEqual(["SrTiO3(100)"]);
  });
});

describe("where the peaks come from", () => {
  it("finds them in the plotted pattern first when there is no fit, then lets one be left out", async () => {
    vi.mocked(findXrdPeaks).mockResolvedValue({ peaks: [
      { center: 62.35, height: 5, fwhm: 0.1, bg: 0 }, { center: 42.9, height: 9, fwhm: 0.1, bg: 0 },
    ] as never, background: [], rejected: [] });
    useApp.setState((s) => ({ datasets: s.datasets.map((d) => ({ ...d, data: { ...scan({ ...META, wavelength_a: 1.5406 }),
      time: Array.from({ length: 40 }, (_v, i) => 20 + i * 1.5), values: Array.from({ length: 40 }, (_v, i) => [i % 7]) } })) }));
    render(<PhaseIdentifySection />);
    identify();
    await screen.findByRole("region", { name: "Phase 1: MgO" });
    expect(lastBody()).toMatchObject({ peaks: [42.9, 62.35], intensities: [9, 5], exclude_peaks: [] });
    fireEvent.click(screen.getByRole("checkbox", { name: "Use the peak at 42.900°", hidden: true }));
    expect(screen.getByText(/changed. Identify again/)).toBeInTheDocument();
    expect(screen.queryByRole("region", { name: "Phase 1: MgO" })).toBeNull();
    identify();
    await screen.findByRole("region", { name: "Phase 1: MgO" });
    expect(lastBody().exclude_peaks).toEqual([0]);
    expect(findXrdPeaks).toHaveBeenCalledTimes(1); // the found list is kept
  });

  it("says so when no peak is found", async () => {
    vi.mocked(findXrdPeaks).mockResolvedValue({ peaks: [], background: [], rejected: [] });
    useApp.setState((s) => ({ datasets: s.datasets.map((d) => ({ ...d, data: { ...d.data,
      time: Array.from({ length: 40 }, (_v, i) => 20 + i), values: Array.from({ length: 40 }, () => [1]) } })) }));
    render(<PhaseIdentifySection />);
    identify();
    expect(await screen.findByRole("alert")).toHaveTextContent("No peaks were found in the plotted pattern");
    expect(xrdMatch).not.toHaveBeenCalled();
  });
});

describe("candidates", () => {
  it("adds a CIF as a candidate and lets it be taken out", async () => {
    vi.mocked(openFilePicker).mockImplementation((pick) => pick([new File(["x"], "sto.cif")]));
    vi.mocked(uploadStructure).mockResolvedValue({
      name: "STO", source_name: "sto.cif", formula: "Sr Ti O3", space_group: "Pm-3m", atom_sites: [],
      cell: { a: 3.905, b: 3.905, c: 3.905, alpha: 90, beta: 90, gamma: 90 },
      cell_atoms: [{ label: "Sr1", symbol: "Sr", x: 0, y: 0, z: 0, occupancy: 1 }],
    });
    render(<PhaseIdentifySection />);
    typePeaks("42.9, 62.35");
    fireEvent.click(button("Add CIF…"));
    const box = await screen.findByRole("checkbox", { name: "STO (CIF)" });
    identify();
    await screen.findByRole("region", { name: "Phase 1: MgO" });
    expect(lastBody().structures).toMatchObject([{ name: "STO", atoms: [{ symbol: "Sr" }] }]);
    fireEvent.click(box);
    fireEvent.click(screen.getByRole("checkbox", { name: "Built-in phases" }));
    expect(screen.getByRole("alert")).toHaveTextContent("Choose at least one set of candidate phases.");
    expect(button("Identify phases")).toBeDisabled();
  });

  it("reports a CIF that cannot be read", async () => {
    vi.mocked(openFilePicker).mockImplementation((pick) => pick([new File(["x"], "bad.cif")]));
    vi.mocked(uploadStructure).mockRejectedValue(new Error("no unit cell"));
    render(<PhaseIdentifySection />);
    fireEvent.click(button("Add CIF…"));
    expect(await screen.findByText("bad.cif: no unit cell")).toBeInTheDocument();
  });

  it("offers the reference sticks on the graph, but not the overlays this app drew", async () => {
    const stick = { intensity: 0.8, baseline: 0, height: 0.2, color: "#000000", visible: true, showLabel: false };
    useApp.setState({ refLines: [
      { id: "r1", axis: "x", value: 42.9, label: "(200)", groupId: "g", groupLabel: "MgO file · λ 1.54060 Å", stick },
      { id: "r2", axis: "x", value: 30, label: "(1)", groupId: "h", groupLabel: "Si (built-in) · λ 1.54060 Å", stick },
      { id: "r3", axis: "x", value: 31, label: "(1)", groupId: "i", groupLabel: "NiO (candidate) · λ 1.54060 Å", stick },
    ] });
    render(<PhaseIdentifySection />);
    typePeaks("42.9, 62.35");
    expect(screen.getByRole("checkbox", { name: "1 reference pattern on the graph" })).toBeChecked();
    identify();
    await screen.findByRole("region", { name: "Phase 1: MgO" });
    expect(lastBody().patterns).toEqual([{ name: "MgO file", wavelength: 1.5406, lines: [{ two_theta: 42.9, label: "(200)", intensity: 0.8 }] }]);
  });
});

describe("refusals", () => {
  it("waits for the wavelength to be confirmed when the file records none, for that value only", () => {
    openPattern(META);
    render(<PhaseIdentifySection />);
    typePeaks("42.9, 62.35");
    expect(button("Identify phases")).toBeDisabled();
    fireEvent.click(screen.getByRole("checkbox", { name: /the file records none/ }));
    expect(button("Identify phases")).toBeEnabled();
    fireEvent.change(screen.getByLabelText("λ"), { target: { value: "1.79" } });
    expect(button("Identify phases")).toBeDisabled();
  });

  it("asks about an x axis the file does not name", () => {
    openPattern({ x_column_long: "Col1", wavelength_a: 1.5406 });
    render(<PhaseIdentifySection />);
    typePeaks("42.9, 62.35");
    expect(screen.getByRole("alert")).toHaveTextContent("confirm that it is 2θ");
    fireEvent.click(screen.getByRole("checkbox", { name: /The x axis is 2θ in degrees/ }));
    expect(button("Identify phases")).toBeEnabled();
  });

  it("refuses an axis that is not 2θ and a one-point scan", () => {
    openPattern({ x_column_long: "Temperature", x_column_unit: "K", wavelength_a: 1.5406 });
    const { unmount } = render(<PhaseIdentifySection />);
    expect(screen.getByRole("alert")).toHaveTextContent("not 2θ in degrees");
    unmount();
    openPattern();
    useApp.setState((s) => ({ datasets: s.datasets.map((d) => ({ ...d, data: { ...d.data, time: [40], values: [[1]] } })) }));
    render(<PhaseIdentifySection />);
    expect(screen.getByRole("alert")).toHaveTextContent("The scan covers no 2θ range.");
  });

  it("shows the backend's refusal", async () => {
    vi.mocked(xrdMatch).mockRejectedValue(new Error("no candidate phase is made only of the chosen elements"));
    render(<PhaseIdentifySection />);
    typePeaks("42.9, 62.35");
    identify();
    expect(await screen.findByRole("alert")).toHaveTextContent("made only of the chosen elements");
  });

  it("drops an answer that arrives after another worksheet was selected", async () => {
    let land!: (r: XrdMatchResult) => void;
    vi.mocked(xrdMatch).mockReturnValue(new Promise((resolve) => { land = resolve; }));
    useApp.setState((s) => ({ datasets: [...s.datasets, { id: "d2", name: "other.xy", data: scan({ ...META, wavelength_a: 1.5406 }) }] }));
    render(<PhaseIdentifySection />);
    typePeaks("42.9, 62.35");
    identify();
    const busy = await screen.findByRole("button", { name: "Identifying…" });
    // The stage stays readable while it runs: no spinner painted over the label.
    expect(busy).not.toHaveClass("qz-loading");
    expect(busy).toHaveAttribute("aria-busy", "true");
    expect(busy).toBeDisabled();
    act(() => useApp.setState({ activeId: "d2" }));
    await act(async () => land(answerOf()));
    expect(screen.queryByRole("region", { name: "Identified phases" })).toBeNull();
    expect(button("Identify phases")).toBeInTheDocument(); // not stuck on "Identifying…"
  });
});

describe("what it writes", () => {
  async function answered(result = answerOf()) {
    vi.mocked(xrdMatch).mockResolvedValue(result);
    render(<PhaseIdentifySection />);
    typePeaks("42.9, 62.35, 33.3");
    identify();
    await screen.findByRole("region", { name: "Identified phases" });
  }

  it("toggles a candidate's lines on the graph, scaled by intensity, labels on the strong ones", async () => {
    await answered();
    const table = screen.getByRole("table", { name: "candidate phases" });
    const show = within(table).getByRole("button", { name: "Show the lines of NiO on the graph" });
    fireEvent.click(show);
    const sticks = useApp.getState().refLines;
    expect(sticks.map((r) => [r.value, r.label, r.stick?.intensity, r.stick?.showLabel])).toEqual([
      [42.92, "(200)", 1, true], [62.3, "(220)", 0.45, true], [74.7, "(311)", 0.04, false],
    ]);
    expect(show).toHaveAttribute("aria-pressed", "true");
    // Looking at an overlay does not outdate the answer.
    expect(screen.getByRole("region", { name: "Identified phases" })).toBeInTheDocument();
    fireEvent.click(show);
    expect(useApp.getState().refLines).toEqual([]);
    expect(show).toHaveAttribute("aria-pressed", "false");
  });

  it("keeps a CIF and a built-in phase of the same name apart, in the table and on the graph", async () => {
    await answered(answerOf({ ranked: [candidate("MgO"), candidate("MgO", { source: "structure" })], phases: [] }));
    fireEvent.click(button("Show the lines of MgO (CIF) on the graph"));
    expect(button("Show the lines of MgO (CIF) on the graph")).toHaveAttribute("aria-pressed", "true");
    expect(button("Show the lines of MgO on the graph")).toHaveAttribute("aria-pressed", "false");
  });

  it("offers no overlay for a pattern that is on the graph already", async () => {
    await answered(answerOf({ ranked: [candidate("MgO file", { source: "pattern" })], phases: [] }));
    expect(screen.queryByRole("button", { name: /Show the lines of MgO file/ })).toBeNull();
  });

  it("Accept saves the identification with its settings, once, as one undo step", async () => {
    await answered();
    fireEvent.click(button("Accept"));
    expect(await screen.findByRole("button", { name: "Accepted" })).toBeDisabled();
    const s = useApp.getState();
    expect(s.analysisResults).toHaveLength(1);
    const saved = s.analysisResults[0]!;
    expect(saved).toMatchObject({ name: "Phases · film.xy", producer: { id: "phase-identification" }, sources: [{ datasetId: "d1" }] });
    expect(saved.parameters?.recipe).toMatchObject({ wavelengthA: 1.5406, toleranceDeg: 0.2, peakSource: "3 peaks typed in", candidates: "built-in phases" });
    expect(s.history.map((h) => h.label)).toEqual(["accept phase identification"]);
  });

  it("Accept drops the (hkl) text of the overlays, which would sit on the new peak labels", async () => {
    await answered();
    fireEvent.click(within(screen.getByRole("table", { name: "candidate phases" })).getByRole("button", { name: "Show the lines of MgO on the graph" }));
    expect(useApp.getState().refLines.some((r) => r.stick?.showLabel)).toBe(true);
    fireEvent.click(button("Accept"));
    await screen.findByRole("button", { name: "Accepted" });
    expect(useApp.getState().refLines).toHaveLength(3);
    expect(useApp.getState().refLines.some((r) => r.stick?.showLabel)).toBe(false);
  });

  it("refuses to save against data that changed since the search", async () => {
    await answered();
    const { acceptPhases } = await import("../../../store/phaseId");
    const before = useApp.getState().datasets[0]!;
    act(() => useApp.setState({ datasets: [{ ...before, data: { ...before.data, values: [[9], [9], [9], [9]] } }] }));
    expect(await acceptPhases(before, {} as never, answerOf())).toBeNull();
    expect(useApp.getState().analysisResults).toEqual([]);
    expect(useApp.getState().status).toMatch(/data changed/);
  });
});
