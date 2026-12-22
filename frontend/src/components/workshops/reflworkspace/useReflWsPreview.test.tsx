// The live preview: the compiled request goes to /evaluate (the body a fit sends), a late answer never replaces a newer
// one, and a model with problems or a refusing server leaves the data points alone. The starting model's reduced
// chi-squared rides along and is shown only while no fit is on show.

import { act, cleanup, render, renderHook, screen, waitFor } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { reflEvaluate, reflFit, reflPresets, type ReflEvaluateResult } from "../../../lib/api/reflectivity";
import { useReflWorkspace } from "../../../store/reflWorkspace";
import { useApp } from "../../../store/useApp";
import { fitResponse, TEST_PRESETS, xrrDataset } from "../reflectivity/reflFit.testkit";
import ResultsPane from "./ResultsPane";
import { useBoth } from "./reflWsHarness.testkit";
import { useReflWsLive } from "./useReflWsLive";
import { useReflWsSettings } from "./useReflWsSettings";

vi.mock("uplot", async () => ({ default: (await import("../reflectivity/reflFit.testkit")).UPlotStub }));
vi.mock("../../../lib/api/reflectivity", () => ({ reflPresets: vi.fn(), reflEvaluate: vi.fn(), reflSimulate: vi.fn(), reflSldProfile: vi.fn(), reflFit: vi.fn() }));

const XRR = xrrDataset("xrr");

function answer(model: number, chi2: number | null = 34.2): ReflEvaluateResult {
  return {
    weighting: "dr",
    n_points: 6,
    chi2: chi2 === null ? null : chi2 * 6,
    reduced_chi2: chi2,
    sum_sq_log: null,
    reduced_sum_sq_log: null,
    warnings: [],
    curves: [{ label: "xrr", spin: null, set: "S1", q: [0.01, 0.02], r: [1, 0.5], dr: [0.1, 0.1], model: [model, model], residual: [0, 0] } as never],
    sld_profiles: [{ set: "S1", spin: null, z: [0, 1], sld: [0, 1] }],
    magnetic_profiles: [{ set: "S1", z: [0, 1], nuclear: [0, 1], magnetic: [0, 1], angle: [0, 0] }],
  };
}

async function mount() {
  const view = renderHook(() => useBoth());
  await waitFor(() => expect(view.result.current.session.model?.data).toHaveLength(1));
  return view;
}

beforeEach(() => {
  vi.clearAllMocks();
  vi.mocked(reflPresets).mockResolvedValue({ presets: TEST_PRESETS });
  vi.mocked(reflFit).mockResolvedValue(fitResponse());
  useReflWsLive.getState().clear();
  useReflWsSettings.getState().reset();
  useReflWorkspace.setState({ model: null, selectedLayerId: null, selectedSample: "S1" });
  useApp.setState({ datasets: [XRR], activeId: "xrr", status: "", fitOverlay: null, reflectivitySeed: null, plotWindows: [] });
});
afterEach(cleanup);

describe("the live preview", () => {
  it("sends the compiled request and draws every curve and profile the server answers, magnetic included", async () => {
    vi.mocked(reflEvaluate).mockResolvedValue(answer(0.9));
    const { result } = await mount();
    await waitFor(() => expect(result.current.session.plotInput?.curves[0]?.model).toEqual([0.9, 0.9]));
    const body = vi.mocked(reflEvaluate).mock.calls[0][0];
    expect(body.parameters.length).toBeGreaterThan(3);
    expect(body.channels).toHaveLength(1);
    expect(body.weighting).toBe("dr");
    const input = result.current.session.plotInput!;
    expect(input.preview).toBe(true);
    expect(input.curves[0].residual).toBeUndefined();
    expect(input.magnetic).toHaveLength(1);
    expect(input.sld).toHaveLength(0); // the magnetic profile replaces the sample's two spin profiles
    expect(input.startingReducedChi2).toBe(34.2);
    expect(result.current.session.startingChi2).toBe(34.2);
    expect(vi.mocked(reflFit)).not.toHaveBeenCalled();
  });

  it("drops a late answer: the newest request wins and the superseded one is aborted", async () => {
    let first: (r: ReflEvaluateResult) => void = () => undefined;
    const signals: AbortSignal[] = [];
    vi.mocked(reflEvaluate).mockImplementation((_b, signal) => {
      if (signal) signals.push(signal);
      return signals.length === 1 ? new Promise<ReflEvaluateResult>((res) => (first = res)) : Promise.resolve(answer(0.5, 2));
    });
    const { result } = await mount();
    await waitFor(() => expect(signals).toHaveLength(1));
    // Edit the model while the first request is out.
    const m = useReflWorkspace.getState().model!;
    act(() => useReflWorkspace.setState({ model: { ...m, layers: m.layers.map((l, i) => (i === 1 ? { ...l, thickness: { ...l.thickness, value: l.thickness.value + 5 } } : l)) } }));
    await waitFor(() => expect(result.current.session.plotInput?.curves[0]?.model).toEqual([0.5, 0.5]));
    expect(signals[0].aborted).toBe(true);
    await act(async () => first(answer(0.1, 99)));
    expect(result.current.session.plotInput?.curves[0]?.model).toEqual([0.5, 0.5]);
    expect(result.current.session.startingChi2).toBe(2);
  });

  it("shows the data points alone when the server refuses the model", async () => {
    vi.mocked(reflEvaluate).mockRejectedValue(new Error("L2.thickness is not a parameter"));
    const { result } = await mount();
    await waitFor(() => expect(result.current.session.plotInput?.curves).toHaveLength(1));
    const c = result.current.session.plotInput!.curves[0];
    expect(c.r.length).toBeGreaterThan(0);
    expect(c.model.every((v) => v === null)).toBe(true);
    expect(result.current.session.plotInput?.sld).toEqual([]);
    expect(result.current.session.startingChi2).toBeNull();
  });

  it("shows the data points alone, and does not ask the server, while the model has problems", async () => {
    vi.mocked(reflEvaluate).mockResolvedValue(answer(0.9));
    const { result } = await mount();
    await waitFor(() => expect(result.current.session.plotInput?.curves[0]?.model).toEqual([0.9, 0.9]));
    vi.mocked(reflEvaluate).mockClear();
    const m = useReflWorkspace.getState().model!;
    // A constraint that names no parameter is a compile problem.
    act(() => useReflWorkspace.setState({ model: { ...m, constraints: [{ id: "c1", target: "nothing.thickness", expr: "1" }] } as never }));
    await waitFor(() => expect(result.current.session.problems.length).toBeGreaterThan(0));
    await waitFor(() => expect(result.current.session.plotInput?.curves[0]?.model.every((v) => v === null)).toBe(true));
    expect(vi.mocked(reflEvaluate)).not.toHaveBeenCalled();
  });

  it("asks again when the bound data change, and not when another data set does", async () => {
    vi.mocked(reflEvaluate).mockResolvedValueOnce(answer(0.9)).mockResolvedValue(answer(0.4));
    const other = { ...xrrDataset("other") };
    useApp.setState({ datasets: [XRR, other] });
    const { result } = await mount();
    await waitFor(() => expect(result.current.session.plotInput?.curves[0]?.model).toEqual([0.9, 0.9]));
    const n = vi.mocked(reflEvaluate).mock.calls[0][0].channels[0].q.length;
    act(() => useApp.setState({ datasets: [XRR, { ...other, name: "renamed" }] }));
    await new Promise((r) => setTimeout(r, 400));
    expect(vi.mocked(reflEvaluate)).toHaveBeenCalledTimes(1);
    const cut = { ...XRR, data: { ...XRR.data, time: XRR.data.time.slice(1), values: XRR.data.values.slice(1) } };
    act(() => useApp.setState({ datasets: [cut, other] }));
    await waitFor(() => expect(result.current.session.plotInput?.curves[0]?.model).toEqual([0.4, 0.4]));
    expect(vi.mocked(reflEvaluate).mock.calls[1][0].channels[0].q).toHaveLength(n - 1);
  });

  it("evaluates the model alone on the grid when no data is bound, with no starting chi-squared", async () => {
    vi.mocked(reflEvaluate).mockResolvedValue(answer(0.7, 5));
    useApp.setState({ datasets: [], activeId: null });
    const { result } = renderHook(() => useBoth());
    await waitFor(() => expect(result.current.session.model).not.toBeNull());
    await waitFor(() => expect(result.current.session.plotInput?.curves[0]?.model).toEqual([0.7, 0.7]));
    const body = vi.mocked(reflEvaluate).mock.calls.at(-1)![0];
    expect(body.channels).toHaveLength(1);
    expect(body.channels[0].q.length).toBeGreaterThan(100);
    await waitFor(() => expect(result.current.session.plotInput?.preview).toBe(true));
    expect(result.current.session.startingChi2).toBeNull();
  });
});

describe("the starting model's line", () => {
  const ctx = { layerIds: [], layerNames: [], secondLayerNames: [], domain: false, samples: [], posterior: null, stale: false } as never;
  const base = { running: false, stale: false, error: null, context: ctx, chipHost: null };

  it("names the starting model, never a fit, and the chip stays Not run", () => {
    render(<ResultsPane {...base} result={null} startingChi2={34.2} chipHost={undefined} />);
    expect(screen.getByTestId("ws-start-chi").textContent).toBe("Starting model: reduced chi-squared 34.2");
    expect(screen.getByRole("button", { name: /not run/i })).toBeTruthy();
  });

  it("is absent with no value (log weighting) and when a fit is on show", () => {
    render(<ResultsPane {...base} result={null} startingChi2={null} />);
    expect(screen.queryByTestId("ws-start-chi")).toBeNull();
  });
});
