// Hand-offs into the workspace: a layer from the SLD calculator and a planned film stack. (Ported from the
// old window's useReflectivity and reflStackSeedHandoff tests.) A film stack is a whole new model: it never
// silently replaces one the user has touched, only the latest question counts, and a closed workspace ignores
// an answer that comes late. A blank-SLD row blocks the run and the apply.

import { act, renderHook, waitFor } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";

import { reflFit, reflPresets } from "../../../lib/api/reflectivity";
import { askConfirm } from "../../../store/confirmDialog";
import { useReflWorkspace } from "../../../store/reflWorkspace";
import type { StackSeed } from "../../../store/workshopFlags";
import { useApp } from "../../../store/useApp";
import { TEST_PRESETS, xrrDataset } from "../reflectivity/reflFit.testkit";
import { useBoth } from "./reflWsHarness.testkit";
import { useReflWsLive } from "./useReflWsLive";
import { useReflWsSettings } from "./useReflWsSettings";
import { useReflWsLayout } from "../../../store/reflWsLayout";

vi.mock("uplot", async () => ({ default: (await import("../reflectivity/reflFit.testkit")).UPlotStub }));
vi.mock("../../../store/confirmDialog", () => ({ askConfirm: vi.fn() }));
vi.mock("../../../lib/api/reflectivity", () => ({ reflPresets: vi.fn(), reflSimulate: vi.fn(), reflSldProfile: vi.fn(), reflFit: vi.fn() }));

// Air / film (SLD known) / substrate (SLD blank).
const SEED: StackSeed = {
  label: "film stack",
  stack: [
    { name: "film", thicknessA: 200, sld: { xray: 4e-5, neutron: 2e-6, xrayAbs: 0 } },
    { name: "substrate", thicknessA: null, sld: { xray: null, neutron: null, xrayAbs: null } },
  ],
};

const model = () => useReflWorkspace.getState().model!;

async function mount() {
  const view = renderHook(() => useBoth());
  await waitFor(() => expect(view.result.current.session.model?.data).toHaveLength(1));
  return view;
}

beforeEach(() => {
  useReflWsLayout.setState({ tab: "sample", folded: false, width: 540 });
  vi.clearAllMocks();
  vi.mocked(reflPresets).mockResolvedValue({ presets: TEST_PRESETS });
  useReflWsLive.getState().clear();
  useReflWsSettings.getState().reset();
  useReflWorkspace.setState({ model: null, selectedLayerId: null, selectedSample: "S1" });
  useApp.setState({ datasets: [xrrDataset("xrr")], activeId: "xrr", status: "", reflectivitySeed: null });
});

describe("an SLD layer from the calculator", () => {
  it("is added as a manual layer just above the substrate, with its provenance on the status line", async () => {
    await mount();
    expect(model().layers).toHaveLength(3);
    act(() => useApp.getState().seedReflectivityLayer({ sld: 3.47e-6, label: "SiO2 neutron" }));
    await waitFor(() => expect(model().layers).toHaveLength(4));
    expect(model().layers[2]).toMatchObject({ preset: "", sld: { value: 3.47e-6 } });
    expect(model().layers[3].preset).toBe("Silicon");
    expect(useApp.getState().reflectivitySeed).toBeNull();
    expect(useApp.getState().status).toContain("SiO2 neutron");
  });
});

describe("film-stack hand-off", () => {
  it("builds a new model on an untouched workspace without asking, and the blank SLD blocks the run", async () => {
    const { result } = await mount();
    act(() => useApp.getState().seedReflectivityLayer(SEED));
    await waitFor(() => expect(model().layers[1].thickness.value).toBe(200));
    expect(askConfirm).not.toHaveBeenCalled();
    expect(model().layers).toHaveLength(3);
    expect(model().layers[2].sldPending).toBe(true);
    expect(model().data).toHaveLength(1); // the data stays bound
    expect(useApp.getState().reflectivitySeed).toBeNull();
    await waitFor(() => expect(result.current.session.problems.join(" ")).toMatch(/SLD not set for layer 2/));
    await act(async () => {
      await result.current.fit.run();
    });
    expect(reflFit).not.toHaveBeenCalled();
    expect(result.current.fit.error).toMatch(/SLD not set for layer 2/);
  });

  it("never replaces a touched model unless the user confirms", async () => {
    await mount();
    act(() => useReflWorkspace.getState().updateLayerParam(model().layers[1].id, "thickness", { value: 321 }));
    vi.mocked(askConfirm).mockResolvedValue(false);
    act(() => useApp.getState().seedReflectivityLayer(SEED));
    await waitFor(() => expect(useApp.getState().status).toContain("cancelled"));
    expect(askConfirm).toHaveBeenCalledTimes(1);
    expect(model().layers[1].thickness.value).toBe(321);
    expect(model().layers[2].preset).toBe("Silicon");

    vi.mocked(askConfirm).mockResolvedValue(true);
    act(() => useApp.getState().seedReflectivityLayer(SEED));
    await waitFor(() => expect(model().layers[1].thickness.value).toBe(200));
  });

  it("a fit setting is a touch too: a stale fixed value is asked about, then replaced", async () => {
    await mount();
    act(() => useReflWorkspace.getState().updateLayerParam(model().layers[1].id, "roughness", { vary: true }));
    vi.mocked(askConfirm).mockResolvedValue(true);
    act(() => useApp.getState().seedReflectivityLayer(SEED));
    await waitFor(() => expect(model().layers[1].thickness.value).toBe(200));
    expect(askConfirm).toHaveBeenCalledTimes(1);
    expect(model().layers[1].roughness.vary).toBe(true); // the seeded roughness is a placeholder to fit, not the old setting
  });

  it("a second send while the question is open wins; the stale first one stays silent", async () => {
    await mount();
    act(() => useReflWorkspace.getState().updateLayerParam(model().layers[1].id, "thickness", { value: 321 }));
    let answerFirst: ((ok: boolean) => void) | null = null;
    vi.mocked(askConfirm)
      .mockImplementationOnce(() => new Promise<boolean>((r) => { answerFirst = r; }))
      .mockResolvedValueOnce(true);
    act(() => useApp.getState().seedReflectivityLayer({ ...SEED, stack: [{ ...SEED.stack[0], thicknessA: 111 }, SEED.stack[1]] }));
    await waitFor(() => expect(answerFirst).not.toBeNull());
    act(() => useApp.getState().seedReflectivityLayer(SEED));
    await waitFor(() => expect(model().layers[1].thickness.value).toBe(200));
    const status = useApp.getState().status;
    await act(async () => {
      answerFirst?.(false); // the replaced question settles "no"
      await Promise.resolve();
    });
    expect(useApp.getState().status).toBe(status);
    expect(useApp.getState().status).not.toContain("cancelled");
    expect(model().layers[1].thickness.value).toBe(200);
  });

  it("keeps the data bound while the question was open", async () => {
    await mount();
    act(() => useReflWorkspace.getState().updateLayerParam(model().layers[1].id, "thickness", { value: 321 }));
    let answer: ((ok: boolean) => void) | null = null;
    vi.mocked(askConfirm).mockImplementationOnce(() => new Promise<boolean>((r) => { answer = r; }));
    act(() => useApp.getState().seedReflectivityLayer(SEED));
    await waitFor(() => expect(answer).not.toBeNull());
    // e.g. a lazy file arriving and binding its other cross section
    const bound = [model().data[0], model().data[0]];
    act(() => useReflWorkspace.setState({ model: { ...model(), data: bound } }));
    await act(async () => {
      answer?.(true);
      await Promise.resolve();
    });
    expect(model().layers[1].thickness.value).toBe(200);
    expect(model().data).toHaveLength(2);
  });

  it("does nothing after the workspace is closed", async () => {
    const { unmount } = await mount();
    act(() => useReflWorkspace.getState().updateLayerParam(model().layers[1].id, "thickness", { value: 321 }));
    let answer: ((ok: boolean) => void) | null = null;
    vi.mocked(askConfirm).mockImplementationOnce(() => new Promise<boolean>((r) => { answer = r; }));
    act(() => useApp.getState().seedReflectivityLayer(SEED));
    await waitFor(() => expect(answer).not.toBeNull());
    unmount();
    useApp.setState({ status: "" });
    await act(async () => {
      answer?.(true);
      await Promise.resolve();
    });
    expect(useApp.getState().status).toBe("");
    expect(model().layers[1].thickness.value).toBe(321);
  });

  it("applying a result re-checks the block even with a result in hand", async () => {
    vi.mocked(reflFit).mockResolvedValue({
      parameters: [{ name: "L1.thickness", value: 150, stderr: null, vary: true, tie: null, at_bound: false }],
      free: ["L1.thickness"], correlation: [], chi2: 1, reduced_chi2: 1, sum_sq_log: null, reduced_sum_sq_log: null,
      n_points: 3, n_free: 1, success: true, message: "ok", n_evaluations: 3, weighting: "dr",
      curves: [{ label: "c", spin: null, q: [0.01, 0.02, 0.03], r: [1, 0.5, 0.2], dr: [0.01, 0.01, 0.01], model: [0.9, 0.4, 0.1], residual: [] }],
      sld_profiles: [{ spin: null, z: [-10, 0, 10], sld: [0, 7e-5, 2e-5] }], warnings: [],
    } as never);
    const { result } = await mount();
    await act(async () => {
      await result.current.fit.run();
    });
    expect(result.current.fit.result).not.toBeNull();
    // the layer is edited to a blank-SLD row without changing its signature
    act(() => useReflWorkspace.setState({ model: { ...model(), layers: model().layers.map((l, i) => (i === 1 ? { ...l, sldPending: true } : l)) } }));
    await waitFor(() => expect(result.current.session.problems.join(" ")).toMatch(/SLD not set for layer 1/));
    act(() => result.current.session.applyToModel());
    expect(result.current.fit.error).toMatch(/cannot apply: SLD not set for layer 1/);
    expect(model().layers[1].thickness.value).toBe(150); // the fit's own value, written when it finished
  });
});
