// Fitting a graded (spline) layer end to end through the workspace: the request carries the knots as
// parameters plus the `graded` spec, the stored record keeps both, Apply writes the fitted knots back, and a
// DREAM run of that record re-sends the spec. (Ported from the old window's reflFitGradedRun.test.)

import { act, renderHook, waitFor } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";

import { pollReflJob, reflDream, reflFit, reflPresets } from "../../../lib/api/reflectivity";
import { useReflWorkspace } from "../../../store/reflWorkspace";
import { useApp } from "../../../store/useApp";
import { dreamResult, fitResponse, TEST_PRESETS, xrrDataset } from "../reflectivity/reflFit.testkit";
import { recordsFor } from "../reflectivity/reflFitRecord";
import { useBoth } from "./reflWsHarness.testkit";
import { useReflWsLive } from "./useReflWsLive";
import { useReflWsSettings } from "./useReflWsSettings";
import { useReflWsLayout } from "../../../store/reflWsLayout";

vi.mock("uplot", async () => ({ default: (await import("../reflectivity/reflFit.testkit")).UPlotStub }));
vi.mock("../../../lib/api/reflectivity", () => ({
  reflPresets: vi.fn(), reflSimulate: vi.fn(), reflSldProfile: vi.fn(), reflFit: vi.fn(), reflDream: vi.fn(), pollReflJob: vi.fn(), cancelReflJob: vi.fn(),
}));

const realResolve = useApp.getState().resolveDataset;
const model = () => useReflWorkspace.getState().model!;

beforeEach(() => {
  useReflWsLayout.setState({ tab: "sample", folded: false, width: 540 });
  vi.clearAllMocks();
  vi.mocked(reflPresets).mockResolvedValue({ presets: TEST_PRESETS });
  useReflWsLive.getState().clear();
  useReflWsSettings.getState().reset();
  useReflWorkspace.setState({ model: null, selectedLayerId: null, selectedSample: "S1" });
  useApp.setState({ datasets: [xrrDataset()], activeId: "xrr", status: "", fitOverlay: null, reflectivitySeed: null, resolveDataset: realResolve });
});

async function mountHook(graded?: NonNullable<ReturnType<typeof model>["layers"][number]["graded"]>) {
  const view = renderHook(() => useBoth());
  await waitFor(() => expect(view.result.current.session.model?.data).toHaveLength(1));
  if (graded) {
    act(() => {
      const m = model();
      useReflWorkspace.setState({ model: { ...m, layers: m.layers.map((l, i) => (i === 1 ? { ...l, preset: "", sld: { ...l.sld, value: 3e-5 }, isld: { ...l.isld, value: 0 }, graded } : l)) } });
    });
  }
  return view;
}

const FITTED = [
  { name: "L1.thickness", value: 196, stderr: 0.5, vary: true, tie: null, at_bound: false },
  { name: "L1.knot0.sld", value: 2e-5, stderr: null, vary: false, tie: null, at_bound: false },
  { name: "L1.knot1.sld", value: 4.6e-5, stderr: 2e-7, vary: true, tie: null, at_bound: false },
  { name: "L1.knot2.sld", value: 3e-5, stderr: null, vary: false, tie: null, at_bound: false },
];
const KNOTS = { knots: [2e-5, 5e-5, 3e-5], method: "pchip" as const };

describe("fitting a graded layer", () => {
  it("sends the knots as parameters with the graded spec, and stores both", async () => {
    vi.mocked(reflFit).mockResolvedValue(fitResponse({ parameters: FITTED, free: ["L1.thickness", "L1.knot1.sld"] }));
    const { result } = await mountHook(KNOTS);
    act(() => useReflWorkspace.setState({ model: { ...model(), layers: model().layers.map((l, i) => (i === 1 ? { ...l, knotSettings: { sld1: { vary: true, min: 1e-5, max: 8e-5 } } } : l)) } }));
    await act(async () => {
      await result.current.fit.run();
    });
    const body = vi.mocked(reflFit).mock.calls[0][0];
    expect(body.graded).toEqual([{ layer: 1, method: "pchip", slices: 100 }]);
    expect(body.parameters.map((p) => p.name).filter((n) => n.startsWith("L1."))).toEqual(["L1.thickness", "L1.knot0.sld", "L1.knot1.sld", "L1.knot2.sld", "L1.roughness"]);
    expect(body.parameters.find((p) => p.name === "L1.knot1.sld")).toEqual({ name: "L1.knot1.sld", value: 5e-5, vary: true, min: 1e-5, max: 8e-5, tie: null });

    const [saved] = recordsFor(useApp.getState().datasets[0]);
    expect(saved.request.graded).toEqual([{ layer: 1, method: "pchip", slices: 100 }]);
    expect(saved.model.layers[1].graded).toEqual(KNOTS);
    expect(saved.result.parameters.find((p) => p.name === "L1.knot1.sld")?.value).toBe(4.6e-5);

    act(() => result.current.session.applyToModel());
    expect(model().layers[1]).toMatchObject({ thickness: { value: 196 }, graded: { knots: [2e-5, 4.6e-5, 3e-5] } });
  });

  it("re-sends the graded spec when sampling the fit's posterior", async () => {
    vi.mocked(reflFit).mockResolvedValue(fitResponse({ parameters: FITTED, free: ["L1.thickness", "L1.knot1.sld"] }));
    vi.mocked(reflDream).mockResolvedValue({ job_id: "j1", plan: { n_free: 2, n_chains: 10, n_generations: 20, n_evaluations: 300, band_draws: 10 } });
    vi.mocked(pollReflJob).mockResolvedValue(dreamResult() as never);
    const { result } = await mountHook(KNOTS);
    await act(async () => {
      await result.current.fit.run();
    });
    await act(async () => {
      await result.current.fit.dream.run(result.current.fit.liveRecord!);
    });
    const body = vi.mocked(reflDream).mock.calls[0][0];
    expect(body.graded).toEqual([{ layer: 1, method: "pchip", slices: 100 }]);
    expect(body.centre).toMatchObject({ "L1.knot1.sld": 4.6e-5 });
  });

  it("leaves a slab-only request exactly as before", async () => {
    vi.mocked(reflFit).mockResolvedValue(fitResponse());
    const { result } = await mountHook();
    await act(async () => {
      await result.current.fit.run();
    });
    expect(vi.mocked(reflFit).mock.calls[0][0]).not.toHaveProperty("graded");
    expect(recordsFor(useApp.getState().datasets[0])[0].request).not.toHaveProperty("graded");
  });
});

describe("fitting a graded layer's absorption knots at custom positions", () => {
  it("sends the isld knots and the positions, stores both, and applies fitted isld knots", async () => {
    const fitted = [
      ...FITTED,
      { name: "L1.knot0.isld", value: 1e-8, stderr: null, vary: false, tie: null, at_bound: false },
      { name: "L1.knot1.isld", value: 3.5e-8, stderr: 1e-9, vary: true, tie: null, at_bound: false },
      { name: "L1.knot2.isld", value: 0, stderr: null, vary: false, tie: null, at_bound: false },
    ];
    vi.mocked(reflFit).mockResolvedValue(fitResponse({ parameters: fitted, free: ["L1.thickness", "L1.knot1.isld"] }));
    const graded = { ...KNOTS, isld: [1e-8, 2e-8, 0], positions: [0, 0.2, 1] };
    const { result } = await mountHook(graded);
    act(() => useReflWorkspace.setState({ model: { ...model(), layers: model().layers.map((l, i) => (i === 1 ? { ...l, knotSettings: { isld1: { vary: true, min: 0, max: 1e-7 } } } : l)) } }));
    await act(async () => {
      await result.current.fit.run();
    });
    const body = vi.mocked(reflFit).mock.calls[0][0];
    expect(body.graded).toEqual([{ layer: 1, method: "pchip", slices: 100, positions: [0, 0.2, 1] }]);
    expect(body.parameters.map((p) => p.name).filter((n) => n.includes(".knot") && n.endsWith(".isld"))).toEqual(["L1.knot0.isld", "L1.knot1.isld", "L1.knot2.isld"]);
    expect(body.parameters.find((p) => p.name === "L1.knot1.isld")).toEqual({ name: "L1.knot1.isld", value: 2e-8, vary: true, min: 0, max: 1e-7, tie: null });
    const [saved] = recordsFor(useApp.getState().datasets[0]);
    expect(saved.request.graded).toEqual(body.graded);
    expect(saved.model.layers[1].graded).toEqual(graded);
    act(() => result.current.session.applyToModel());
    expect(model().layers[1].graded).toEqual({ ...graded, knots: [2e-5, 4.6e-5, 3e-5], isld: [1e-8, 3.5e-8, 0] });
  });
});
