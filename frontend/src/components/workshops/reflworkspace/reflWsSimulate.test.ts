// "Simulate R(Q)" and "SLD profile" of the workspace model (ported from the old window's useReflectivity
// tests): the rows the server gets in each radiation, the library datasets they add, graded layers through
// their microslabs, a refused model, and the repeat-add guard.

import { beforeEach, describe, expect, it, vi } from "vitest";

import { reflSimulate, reflSldProfile, reflSplineSld } from "../../../lib/api/reflectivity";
import { askCandidates } from "../../../lib/techniqueGuidance";
import { useApp } from "../../../store/useApp";
import { TEST_PRESETS } from "../reflectivity/reflFit.testkit";
import { starterModel } from "./reflWsModelOps";
import { DEFAULT_GRID, simulateToLibrary, sldProfileToLibrary } from "./reflWsSimulate";

vi.mock("../../../lib/api/reflectivity", () => ({ reflPresets: vi.fn(), reflSimulate: vi.fn(), reflSldProfile: vi.fn(), reflSplineSld: vi.fn() }));

beforeEach(() => {
  vi.clearAllMocks();
  useApp.setState({ datasets: [], activeId: null, status: "", history: [], future: [] });
});

describe("simulate to the library", () => {
  it("sends [t, sld, imag, sigma] rows with the X-ray SLD and its absorption", async () => {
    vi.mocked(reflSimulate).mockResolvedValue({ q: [0.01, 0.02], r: [1, 0.5] });
    await simulateToLibrary(starterModel(TEST_PRESETS, "xray"), TEST_PRESETS, DEFAULT_GRID);
    const body = vi.mocked(reflSimulate).mock.calls[0][0];
    expect(body.layers[1]).toEqual([200, 7.18e-5, 5e-7, 5]); // Nickel film: thickness, SLD, imag, roughness
    expect(body.layers[2]).toEqual([0, 2.007e-5, 0, 3]); // Silicon substrate
    expect(body).toMatchObject({ q_min: 0.005, q_max: 0.25, n_points: 400, resolution: null });
  });

  it("uses the neutron SLD and no absorption for neutrons, and the grid it is given", async () => {
    vi.mocked(reflSimulate).mockResolvedValue({ q: [0.01], r: [1] });
    await simulateToLibrary(starterModel(TEST_PRESETS, "neutron"), TEST_PRESETS, { qMin: 0.01, qMax: 0.1, nPoints: 50, resolution: 0.02 });
    const body = vi.mocked(reflSimulate).mock.calls[0][0];
    expect(body.layers[1]).toEqual([200, 9.4e-6, 0, 5]);
    expect(body).toMatchObject({ q_min: 0.01, q_max: 0.1, n_points: 50, resolution: 0.02 });
  });

  it("adds the simulated R(Q) and the SLD(z) profile as datasets of their own", async () => {
    vi.mocked(reflSimulate).mockResolvedValue({ q: [0.01, 0.02, 0.03], r: [1, 0.5, 0.2] });
    vi.mocked(reflSldProfile).mockResolvedValue({ z: [-50, 0, 50], sld: [0, 3e-6, 2e-6] });
    const m = starterModel(TEST_PRESETS, "xray");
    await simulateToLibrary(m, TEST_PRESETS, DEFAULT_GRID);
    await sldProfileToLibrary(m, TEST_PRESETS);
    const [sim, prof] = useApp.getState().datasets;
    expect(sim.name).toMatch(/^Reflectivity model/);
    expect([sim.data.time, sim.data.values, sim.data.labels]).toEqual([[0.01, 0.02, 0.03], [[1], [0.5], [0.2]], ["Reflectivity"]]);
    expect(prof.name).toMatch(/^SLD profile/);
    // the app made both: the curve's technique is known, and neither is ever asked about
    expect(sim.data.metadata.technique).toBe("reflectometry");
    expect(prof.data.metadata.technique).toBeUndefined();
    expect([askCandidates(sim), askCandidates(prof)]).toEqual([[], []]);
    expect([prof.data.time, prof.data.values, prof.data.labels]).toEqual([[-50, 0, 50], [[0], [3e-6], [2e-6]], ["SLD"]]);
  });

  it("a refused model says why and adds no dataset", async () => {
    const m = starterModel(TEST_PRESETS, "xray");
    const blank = { ...m, layers: m.layers.map((l, i) => (i === 2 ? { ...l, sldPending: true } : l)) };
    await expect(simulateToLibrary(blank, TEST_PRESETS, DEFAULT_GRID)).rejects.toThrow(/SLD not set for layer 2/);
    expect(reflSimulate).not.toHaveBeenCalled();
    vi.mocked(reflSimulate).mockRejectedValue(new Error("q_max must exceed q_min"));
    await expect(simulateToLibrary(m, TEST_PRESETS, DEFAULT_GRID)).rejects.toThrow(/q_max/);
    expect(useApp.getState().datasets).toHaveLength(0);
  });

  it("goes through a graded layer's microslabs, for R(Q) and for the profile", async () => {
    vi.mocked(reflSplineSld).mockResolvedValue({ z: [0, 100, 200], sld: [2e-6, 4e-6, 6e-6], layers: [[0, 2e-6, 0, 0], [100, 3e-6, 0, 0], [100, 5e-6, 0, 0], [0, 6e-6, 0, 0]] });
    vi.mocked(reflSimulate).mockResolvedValue({ q: [0.01], r: [1] });
    vi.mocked(reflSldProfile).mockResolvedValue({ z: [0], sld: [0] });
    const m0 = starterModel(TEST_PRESETS, "xray");
    const m = { ...m0, layers: m0.layers.map((l, i) => (i === 1 ? { ...l, graded: { knots: [2e-6, 6e-6], method: "linear" as const } } : l)) };
    await simulateToLibrary(m, TEST_PRESETS, DEFAULT_GRID);
    await sldProfileToLibrary(m, TEST_PRESETS);
    expect(reflSplineSld).toHaveBeenCalledWith(expect.objectContaining({ z_knots: [0, 200], z_range: [0, 200] }));
    const expected = [[0, 0, 0, 0], [100, 3e-6, 0, 5], [100, 5e-6, 0, 0], [0, 2.007e-5, 0, 3]];
    expect(vi.mocked(reflSimulate).mock.calls[0][0].layers).toEqual(expected);
    expect(vi.mocked(reflSldProfile).mock.calls[0][0].layers).toEqual(expected);
    expect(useApp.getState().datasets.map((d) => d.data.metadata?.graded)).toEqual([1, 1]);
  });
});

describe("repeat Add", () => {
  it("a repeat simulate of the same model adds nothing; a changed model still adds", async () => {
    vi.mocked(reflSimulate).mockResolvedValue({ q: [0.01, 0.02], r: [1, 0.5] });
    const m = starterModel(TEST_PRESETS, "xray");
    await simulateToLibrary(m, TEST_PRESETS, DEFAULT_GRID);
    await simulateToLibrary(m, TEST_PRESETS, DEFAULT_GRID);
    expect(useApp.getState().datasets).toHaveLength(1);
    expect(useApp.getState().status).toContain("already added");
    vi.mocked(reflSimulate).mockResolvedValue({ q: [0.01, 0.02], r: [1, 0.4] });
    await simulateToLibrary(m, TEST_PRESETS, DEFAULT_GRID);
    expect(useApp.getState().datasets).toHaveLength(2);
  });

  it("a repeat SLD profile adds nothing, and a changed model still adds", async () => {
    vi.mocked(reflSldProfile).mockResolvedValue({ z: [-50, 0], sld: [0, 3e-6] });
    const m = starterModel(TEST_PRESETS, "xray");
    await sldProfileToLibrary(m, TEST_PRESETS);
    await sldProfileToLibrary(m, TEST_PRESETS);
    expect(useApp.getState().datasets).toHaveLength(1);
    vi.mocked(reflSldProfile).mockResolvedValue({ z: [-50, 0], sld: [0, 4e-6] });
    await sldProfileToLibrary(m, TEST_PRESETS);
    expect(useApp.getState().datasets).toHaveLength(2);
  });

  it("Add is one undo step and works again after Undo", async () => {
    vi.mocked(reflSimulate).mockResolvedValue({ q: [0.01, 0.02], r: [1, 0.5] });
    const m = starterModel(TEST_PRESETS, "xray");
    await simulateToLibrary(m, TEST_PRESETS, DEFAULT_GRID);
    useApp.getState().undo();
    expect(useApp.getState().datasets).toHaveLength(0);
    await simulateToLibrary(m, TEST_PRESETS, DEFAULT_GRID);
    expect(useApp.getState().datasets).toHaveLength(1);
  });
});
