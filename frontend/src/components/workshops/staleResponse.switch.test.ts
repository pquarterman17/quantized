// A request made on dataset A that answers after the user switched to B must
// change nothing B's panel shows. Each case holds the request open, switches,
// then lets it answer (or fail).

import { act, renderHook, waitFor } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";

import type { DataStruct } from "../../lib/types";
import { useAnalysisSelection } from "../../store/analysisSelection";
import { useApp } from "../../store/useApp";
import { useCurveFit } from "./curvefit/useCurveFit";
import { useFindXY, type FindXYTarget } from "./curvefit/useFindXY";
import { useCurveMeasure } from "./curvemeasure/useCurveMeasure";
import { useHysteresis } from "./hysteresis/useHysteresis";
import { useEllipseFit } from "./implicitfit/useEllipseFit";
import { useOpticalGap } from "./opticalgap/useOpticalGap";
import { usePeakLabels } from "./peaks/usePeakLabels";
import { usePeakWizard } from "./peakwizard/usePeakWizard";
import { useFftThickness } from "./reductions/useFftThickness";
import { useReflectivityFft } from "./reductions/useReflectivityFft";
import { useRsm } from "./rsm/useRsm";
import { useSans } from "./sans/useSans";
import { useSurfaceFit } from "./surfacefit/useSurfaceFit";

const api = vi.hoisted(() => {
  const calls: Record<string, { resolve: (v: unknown) => void; reject: (e: unknown) => void }> = {};
  const held = (name: string) => () => new Promise((resolve, reject) => { calls[name] = { resolve, reject }; });
  return { calls, held };
});
vi.mock("../../lib/api/reductions", async (o) => ({ ...(await o<object>()), fftThickness: api.held("fft"), reflectivityFft: api.held("refl") }));
vi.mock("../../lib/api/rsm", async (o) => ({ ...(await o<object>()), analyzeRsm: api.held("rsm"), rsmStrain: api.held("strain") }));
vi.mock("../../lib/api/curvefit", async (o) => ({
  ...(await o<object>()), findXY: api.held("findXY"),
  listFitModels: vi.fn(async () => ({ models: [] })), autoGuess: api.held("guess"),
}));
vi.mock("./curvefit/curveFitRun", async (o) => ({ ...(await o<object>()), guessFit: api.held("guess") }));
vi.mock("../../lib/api/sans", async (o) => ({ ...(await o<object>()), sansGuinier: api.held("sans") }));
vi.mock("../../lib/api/curveMeasure", async (o) => ({ ...(await o<object>()), measureLevelCrossings: api.held("measure") }));
vi.mock("../../lib/api/analysisExtras", async (o) => ({
  ...(await o<object>()), taucFit: api.held("tauc"), ellipseFit: api.held("ellipse"), surfaceFit: api.held("surface"),
  surfaceModels: vi.fn(async () => [{ name: "plane", label: "Plane", equation: "a", param_names: ["a"], description: "" }]),
  surfaceGuess: vi.fn(async () => ({ p0: [1] })),
}));
vi.mock("../../lib/api/peaks", async (o) => ({ ...(await o<object>()), fitMultiPeak: api.held("peakfit") }));
vi.mock("../../lib/api", async (o) => ({ ...(await o<object>()), peaksIntegrate: api.held("integrate") }));
vi.mock("../../lib/api/magnetometry", () => ({
  hysteresisAnalysis: vi.fn(async () => ({ Hc: 1, Mr: 1, Ms: 1 })),
  hysteresisLoops: vi.fn(async () => ({ loops: [], notes: [] })),
  subtractHysteresisBackground: api.held("subtract"),
}));
vi.mock("../overlays/ParamDialog", async (o) => ({ ...(await o<object>()), askParams: vi.fn(async () => ({ template: "{center}", precision: 2, tolerance: 0.1 })) }));

const N = Array.from({ length: 24 }, (_, i) => i);
const data = (x: number[], cols: [string, string][], metadata: Record<string, unknown> = {}): DataStruct => ({
  time: x, values: x.map((_v, i) => cols.map((_c, k) => (i % 7) + k + 1)), labels: cols.map((c) => c[0]), units: cols.map((c) => c[1]), metadata,
});
const XRD = data(N.map((i) => 10 + i), [["Intensity", "cps"]], { x_column_name: "2-Theta", x_column_unit: "deg" });

/** Load two copies of `d` as datasets "a" (active) and "b". */
function load(d: DataStruct) {
  useApp.setState({
    datasets: [{ id: "a", name: "A.dat", data: d }, { id: "b", name: "B.dat", data: d }],
    activeId: "a", selectedIds: ["a"], xKey: null, yKeys: null, seriesOrder: null,
    analysisResults: [], history: [], future: [], annotations: [],
    resolveDataset: async (id: string) => useApp.getState().datasets.find((x) => x.id === id),
  });
}
const switchToB = () => act(() => useApp.setState({ activeId: "b", selectedIds: ["b"] }));
const asked = (name: string) => waitFor(() => expect(api.calls).toHaveProperty(name));
const answer = (name: string, value: unknown) => act(async () => { api.calls[name]!.resolve(value); });
const fail = (name: string) => act(async () => { api.calls[name]!.reject(new Error("A failed")); });
/** Start an action without waiting for it. */
const start = (f: () => unknown) => act(async () => { void f(); });

beforeEach(() => {
  for (const key of Object.keys(api.calls)) delete api.calls[key];
  useAnalysisSelection.setState({ toolId: null, selection: null, parked: {} });
  load(XRD);
});

describe("an answer that lands after a dataset switch is dropped", () => {
  it("FFT thickness", async () => {
    const { result } = renderHook(() => useFftThickness());
    await start(() => result.current.compute());
    await asked("fft");
    switchToB();
    await answer("fft", { thickness_nm: 5, thickness_axis: [1], fft_magnitude: [1] });
    expect(result.current.result).toBeNull();
    expect(result.current.busy).toBe(false);
  });

  it("reflectivity FFT", async () => {
    const { result } = renderHook(() => useReflectivityFft());
    await start(() => result.current.compute());
    await asked("refl");
    switchToB();
    await answer("refl", { thicknesses_nm: [5], thickness_axis: [1], fft_magnitude: [1] });
    expect(result.current.result).toBeNull();
  });

  it("RSM peaks and strain", async () => {
    load({ ...data(N.slice(0, 4), [["2Theta", "deg"], ["Omega", "deg"], ["I", "cps"], ["Qx", "1/A"], ["Qz", "1/A"]]), metadata: { is2D: true, map_shape: [2, 2] } });
    const peak = (classification: string) => ({ classification, centre_Q: [0.5, 4], centre_angle: [30, 60] });
    const found = { peaks: [peak("substrate"), peak("film")], n_peaks_found: 2 };
    const { result } = renderHook(() => useRsm());
    await start(() => result.current.analyze());
    await asked("rsm");
    switchToB();
    await answer("rsm", found);
    expect(result.current.peaks).toBeNull();

    await start(() => result.current.analyze());
    await answer("rsm", found);
    await start(() => result.current.computeStrain());
    await asked("strain");
    act(() => useApp.setState({ activeId: "a" }));
    await answer("strain", { eps_par: 1 });
    expect(result.current.strain).toBeNull();
  });

  it("Find X / Y", async () => {
    const target: FindXYTarget = { model: "Linear", params: [1, 0], xMin: 0, xMax: 1 };
    const { result, rerender } = renderHook((t: FindXYTarget) => useFindXY(t), { initialProps: target });
    act(() => result.current.setXInput("1"));
    await start(() => result.current.findY());
    rerender({ ...target, params: [2, 0] });
    await answer("findXY", { y: 7 });
    expect(result.current.yResult).toBeNull();
    expect(result.current.history).toEqual([]);
    expect(result.current.busy).toBe(false);
  });

  it("peak wizard fit and integration", async () => {
    const { result } = renderHook(() => usePeakWizard());
    act(() => result.current.addPeakAt(20));
    await start(() => result.current.runFit());
    await asked("peakfit");
    switchToB();
    await answer("peakfit", { peaks: [], success: true });
    expect(result.current.fitResult).toBeNull();

    act(() => result.current.addPeakAt(20));
    await start(() => result.current.runIntegrate());
    await asked("integrate");
    act(() => useApp.setState({ activeId: "a" }));
    await answer("integrate", { peaks: [], total_area: 3 });
    expect(result.current.integrateResult).toBeNull();
  });

  it("peak labels are not drawn on the dataset switched to", async () => {
    let land!: () => void;
    useApp.setState({
      resolveDataset: (id: string) => new Promise((r) => { land = () => r(useApp.getState().datasets.find((x) => x.id === id)); }),
    });
    const peaks = [{ center: 20, height: 2, fwhm: 1, area: null, bg: 0 }] as never;
    const { result } = renderHook(() => usePeakLabels(useApp.getState().datasets[0]!, peaks, null, useApp.getState));
    await start(() => result.current());
    await waitFor(() => expect(land).toBeTypeOf("function"));
    switchToB();
    await act(async () => { land(); });
    expect(useApp.getState().annotations).toEqual([]);
  });

  const loop = () => data([-2, -1, 0, 1, 2, ...N.slice(3)], [["M", "emu"]], { x_column_name: "Magnetic Field", x_column_unit: "Oe" });

  it("hysteresis background subtraction offers no 'Subtract anyway' on B", async () => {
    load(loop());
    const { result } = renderHook(() => useHysteresis());
    await start(() => result.current.subtractBackground());
    await asked("subtract");
    switchToB();
    await answer("subtract", { tails_open: true, tail_message: "A is open", slope: 1, offset: 0, corrected: [] });
    expect(result.current.openTails).toBeNull();
    expect(result.current.bgBusy).toBe(false);
    expect(useApp.getState().status).toMatch(/of "A\.dat" was not applied: A is open/);
  });

  it("a subtracted background is still added for A, without leaving B", async () => {
    load(loop());
    const { result } = renderHook(() => useHysteresis());
    await start(() => result.current.subtractBackground());
    await asked("subtract");
    switchToB();
    await answer("subtract", { tails_open: false, slope: 1, offset: 0, corrected: loop().time.map(() => 1) });
    const s = useApp.getState();
    expect(s.datasets.map((d) => d.name)).toContain("A (bg-sub)");
    expect(s.activeId).toBe("b");
    expect(s.status).toMatch(/added "A \(bg-sub\)" from "A\.dat"/);
    expect(result.current.error).toBeNull();
    expect(result.current.bgBusy).toBe(false);
  });
});

describe("a failure that lands after a dataset switch is not reported on B", () => {
  it("small-angle scattering", async () => {
    load(data(N.map((i) => (i + 1) / 100), [["I", "1/cm"]], { x_column_name: "Q", x_column_unit: "1/A" }));
    const { result } = renderHook(() => useSans());
    await start(() => result.current.compute());
    await asked("sans");
    switchToB();
    await fail("sans");
    expect(result.current.error).toBeNull();
  });

  it("curve measurement", async () => {
    const { result } = renderHook(() => useCurveMeasure());
    act(() => { result.current.set("mode", "level"); result.current.set("level", "0.5"); });
    await start(() => result.current.run());
    await asked("measure");
    switchToB();
    await fail("measure");
    expect(result.current.error).toBeNull();
  });

  it("optical gap", async () => {
    load(data(N.map((i) => 2 + i / 10), [["Absorbance", ""]], { x_column_name: "Energy", x_column_unit: "eV" }));
    const { result } = renderHook(() => useOpticalGap());
    await start(() => result.current.fit());
    await asked("tauc");
    switchToB();
    await fail("tauc");
    expect(result.current.error).toBeNull();
  });

  it("ellipse fit", async () => {
    const { result } = renderHook(() => useEllipseFit());
    await start(() => result.current.fit());
    await asked("ellipse");
    switchToB();
    await fail("ellipse");
    expect(result.current.error).toBeNull();
  });

  it("surface fit", async () => {
    load(data(N, [["y", ""], ["z", ""]]));
    const { result } = renderHook(() => useSurfaceFit());
    await waitFor(() => expect(result.current.p0).toEqual(["1"]));
    await start(() => result.current.fit());
    await asked("surface");
    switchToB();
    await act(async () => {}); // B's own starting-value guess lands (and clears the error line) first
    await fail("surface");
    expect(result.current.error).toBeNull();
  });

  it("curve-fit auto guess", async () => {
    const { result } = renderHook(() => useCurveFit());
    await start(() => result.current.run("guess"));
    await asked("guess");
    switchToB();
    await fail("guess");
    expect(result.current.error).toBeNull();
  });
});
