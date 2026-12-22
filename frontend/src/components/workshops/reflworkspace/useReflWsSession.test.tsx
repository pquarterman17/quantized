// How the workspace binds data: the radiation a file declares, the columns its error roles suggest, a lazy
// data set once fetched, a PNR pair, 2θ with and without a wavelength, and a fit whose data changed while it
// ran. (Ported from the old window's useReflFit tests; the workspace marks that fit out of date instead of
// abandoning it.)

import { act, renderHook, waitFor } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";

import { reflFit, reflPresets, type ReflFitResult } from "../../../lib/api/reflectivity";
import type { Dataset } from "../../../lib/types";
import { useReflWorkspace } from "../../../store/reflWorkspace";
import { useApp } from "../../../store/useApp";
import { fitResponse, TEST_PRESETS, xrrDataset } from "../reflectivity/reflFit.testkit";
import { useBoth } from "./reflWsHarness.testkit";
import { useReflWsLive } from "./useReflWsLive";
import { useReflWsSettings } from "./useReflWsSettings";

vi.mock("uplot", async () => ({ default: (await import("../reflectivity/reflFit.testkit")).UPlotStub }));
vi.mock("../../../lib/api/reflectivity", () => ({ reflPresets: vi.fn(), reflSimulate: vi.fn(), reflSldProfile: vi.fn(), reflFit: vi.fn() }));

const Q = [0.01, 0.02, 0.03, 0.04, 0.05, 0.06];
const XRR = xrrDataset("xrr");
const PNR = {
  id: "pnr",
  name: "film.pnr",
  data: { time: Q, values: Q.map(() => [1e-4, 0.5, 1e-3, 0.4, 1e-3]), labels: ["dQ", "Rpp", "dRpp", "Rmm", "dRmm"], units: ["A-1", "", "", "", ""], metadata: {} },
} as Dataset;
const XRD = { id: "xrd", name: "pattern.xrdml", data: { time: [1, 2, 3], values: [[1], [0.5], [0.2]], labels: ["Counts"], units: ["cts"], metadata: {} } } as Dataset;

const realResolve = useApp.getState().resolveDataset;
const model = () => useReflWorkspace.getState().model!;
const channels = () => model().data.map((d) => d.channel);

async function mountHook() {
  const view = renderHook(() => useBoth());
  await waitFor(() => expect(view.result.current.session.model?.data.length).toBeGreaterThan(0));
  return view;
}

beforeEach(() => {
  vi.clearAllMocks();
  vi.mocked(reflPresets).mockResolvedValue({ presets: TEST_PRESETS });
  useReflWsLive.getState().clear();
  useReflWsSettings.getState().reset();
  useReflWorkspace.setState({ model: null, selectedLayerId: null, selectedSample: "S1" });
  useApp.setState({ datasets: [XRR, PNR, XRD], activeId: "xrr", status: "", fitOverlay: null, reflectivitySeed: null, resolveDataset: realResolve });
});

describe("binding data", () => {
  it("takes the radiation from the file's probe: on open and on data set choice", async () => {
    const withProbe = (d: Dataset, probe: string): Dataset => ({ ...d, id: `${d.id}-${probe}`, data: { ...d.data, metadata: { ...d.data.metadata, probe } } }) as Dataset;
    const nr = withProbe(XRR, "neutron");
    const xr = withProbe(XRR, "x-ray");
    useApp.setState({ datasets: [nr, xr, XRR], activeId: nr.id });
    const { result } = await mountHook();
    expect(model().radiation).toBe("neutron");
    act(() => result.current.session.dataEdits.pickDataset(xr.id));
    expect(model().radiation).toBe("xray");
    act(() => result.current.session.dataEdits.pickDataset(nr.id));
    expect(model().radiation).toBe("neutron");
    // A file that does not say leaves the user's choice alone.
    act(() => result.current.session.dataEdits.pickDataset(XRR.id));
    expect(model().radiation).toBe("neutron");
  });

  it("prefills the data set from the active data's error roles and offers dR weighting", async () => {
    const { result } = await mountHook();
    expect(channels()).toEqual([{ datasetId: "xrr", rCol: 0, drCol: 1, dqCol: 2, dqIsFwhm: false, spin: "none" }]);
    expect(result.current.session.weighting).toBe("dr");
    act(() => result.current.session.dataEdits.patchChannel(0, { drCol: null }));
    expect(result.current.session.weighting).toBe("log"); // dR weighting needs a dR column
  });

  it("prefills a lazy data set once it has been fetched", async () => {
    const lazy = { ...XRR, id: "lazy", pending: {}, data: { ...XRR.data, labels: [], values: [] } } as unknown as Dataset;
    const full = { ...XRR, id: "lazy" };
    useApp.setState({ datasets: [XRR, lazy], resolveDataset: async (id: string) => (id === "lazy" ? full : undefined) });
    const { result } = await mountHook();
    act(() => result.current.session.dataEdits.pickDataset("lazy"));
    await waitFor(() => expect(channels()[0]).toMatchObject({ datasetId: "lazy", drCol: 1, dqCol: 2 }));
  });

  it("a PNR pair binds one channel per spin and offers the magnetic SLD, never for the incident medium", async () => {
    const { result } = await mountHook();
    act(() => result.current.session.dataEdits.pickDataset("pnr"));
    expect(channels().map((c) => c.spin)).toEqual(["+", "-"]);
    const names = result.current.session.model ? (await import("./reflWsCompile")).compile(model()).params.map((p) => p.name) : [];
    expect(names).toContain("L1.msld");
    expect(names).not.toContain("L0.msld");
  });

  it("binding data set 2 to a PNR file takes the columns of data set 2's spin", async () => {
    const { result } = await mountHook(); // one unpolarised data set
    act(() => result.current.session.dataEdits.add());
    expect(channels().map((c) => c.spin)).toEqual(["+", "-"]);
    act(() => result.current.session.dataEdits.patchChannel(1, { datasetId: "pnr" }));
    expect(channels()[1]).toEqual({ datasetId: "pnr", rCol: 3, drCol: 4, dqCol: 0, dqIsFwhm: false, spin: "-" }); // Rmm, dRmm, dQ
  });

  it("a file that states its spin sets the row's, and a contradicting choice says why before any run", async () => {
    // refl1d's .datA is the -- curve: the row used to keep its own spin, and Run fit then did nothing visible.
    const minus = { ...XRR, id: "a", name: "s.datA", data: { ...XRR.data, metadata: { ...XRR.data.metadata, polarization: "--" } } } as Dataset;
    const flip = { ...minus, id: "b", name: "s.datB", data: { ...minus.data, metadata: { ...minus.data.metadata, polarization: "-+" } } } as Dataset;
    useApp.setState({ datasets: [XRR, minus, flip], activeId: "xrr" });
    const { result } = await mountHook();
    act(() => result.current.session.dataEdits.add()); // rows + and -
    act(() => result.current.session.dataEdits.patchChannel(0, { datasetId: "a" }));
    act(() => result.current.session.dataEdits.patchChannel(1, { datasetId: "b" }));
    expect(channels().map((c) => c.spin)).toEqual(["-", "-+"]);
    expect(result.current.session.problems.join(" ")).not.toMatch(/the file says/);
    act(() => result.current.session.dataEdits.patchChannel(0, { spin: "+" }));
    expect(result.current.session.problems.join(" ")).toMatch(/s\.datA .*the file says this curve is spin -/);
    // A file that says nothing keeps the row's choice.
    act(() => result.current.session.dataEdits.patchChannel(0, { datasetId: "xrr" }));
    expect(channels()[0].spin).toBe("+");
  });

  it("2θ data with no wavelength cannot run: the reason is shown and nothing is sent; typing λ clears it", async () => {
    const { result } = await mountHook();
    act(() => result.current.session.dataEdits.pickDataset("xrd"));
    act(() => result.current.session.dataEdits.settings({ xKind: "twotheta" }));
    expect(result.current.session.lambda).toBeNull();
    expect(result.current.session.problems.join(" ")).toMatch(/wavelength is unknown/);
    act(() => result.current.session.dataEdits.settings({ lambda: 1.5406 }));
    expect(result.current.session.lambda).toBe(1.5406);
    expect(result.current.session.problems.join(" ")).not.toMatch(/wavelength/);
  });

  it("2θ takes the wavelength from the file and fits log R without dR, converting Q", async () => {
    vi.mocked(reflFit).mockResolvedValue(fitResponse({ weighting: "log" }));
    const cu: Dataset = { ...XRD, id: "cu", data: { ...XRD.data, metadata: { wavelength_a: 1.5406 } } };
    useApp.setState({ datasets: [XRR, cu], activeId: "cu" });
    const { result } = await mountHook();
    expect(result.current.session.settings.xKind).toBe("twotheta");
    expect(result.current.session.lambda).toBe(1.5406);
    await act(async () => {
      await result.current.fit.run();
    });
    expect(result.current.fit.error).toBeNull();
    const body = vi.mocked(reflFit).mock.calls[0][0];
    expect(body.weighting).toBe("log");
    expect(body.channels[0].q[1]).toBeCloseTo(0.14235584019, 10); // 2θ = 2°
    expect(body.channels[0].dr).toBeNull();
  });
});

describe("a fit whose data changed while it ran", () => {
  it("lands marked out of date: its values are never applied", async () => {
    let finish: (r: ReflFitResult) => void = () => undefined;
    vi.mocked(reflFit).mockImplementation(() => new Promise<ReflFitResult>((resolve) => { finish = resolve; }));
    const { result } = await mountHook();
    let pending: Promise<void> = Promise.resolve();
    act(() => {
      pending = result.current.fit.run();
    });
    await waitFor(() => expect(result.current.fit.busy).toBe(true));
    act(() => result.current.session.dataEdits.patchChannel(0, { drCol: null })); // the binding moves under the run
    await act(async () => {
      finish(fitResponse());
      await pending;
    });
    expect(result.current.fit.error).toBeNull();
    expect(result.current.fit.result).not.toBeNull();
    expect(result.current.fit.stale).toBe(true);
    const before = model();
    act(() => result.current.session.applyToModel());
    expect(model()).toBe(before);
    expect(result.current.fit.error).toMatch(/out of date/);
  });
});
