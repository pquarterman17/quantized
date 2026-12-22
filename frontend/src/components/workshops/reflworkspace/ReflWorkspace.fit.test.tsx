// The fit through the workspace, end to end against a stubbed server: the request it sends, what Apply writes
// back and when it refuses, the "out of date" contract (a fit is stamped with everything it ran on), the
// server's refusal shown as it came, the StatusBar op and Cancel. (Ported from the old window's useReflFit and
// useReflFit.workbench tests. Changed on purpose: a late result after the binding moved is kept but marked out
// of date, where the old window abandoned the run.)

import { act, cleanup, fireEvent, render, renderHook, screen, waitFor } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { reflFit, reflPresets, type ReflFitResult } from "../../../lib/api/reflectivity";
import { usePendingOps } from "../../../store/pendingOps";
import { useReflWorkspace } from "../../../store/reflWorkspace";
import { useApp } from "../../../store/useApp";
import { makePending, restoreResolve } from "../workbench/pendingBook.testkit";
import { fitResponse, TEST_PRESETS, xrrDataset } from "../reflectivity/reflFit.testkit";
import { Harness, useBoth } from "./reflWsHarness.testkit";
import { useReflWsLive } from "./useReflWsLive";
import { useReflWsSettings } from "./useReflWsSettings";
import { useReflWsLayout } from "../../../store/reflWsLayout";

vi.mock("uplot", async () => ({ default: (await import("../reflectivity/reflFit.testkit")).UPlotStub }));
vi.mock("../../../lib/api/reflectivity", () => ({ reflPresets: vi.fn(), reflSimulate: vi.fn(), reflSldProfile: vi.fn(), reflFit: vi.fn() }));

const Q = [0.01, 0.02, 0.03, 0.04, 0.05, 0.06];
const XRR = xrrDataset("xrr");
const model = () => useReflWorkspace.getState().model!;
const film = () => model().layers[1];
const store = () => useReflWorkspace.getState();

async function mountHook() {
  const view = renderHook(() => useBoth());
  await waitFor(() => expect(view.result.current.refl.presets).toHaveLength(TEST_PRESETS.length));
  await waitFor(() => expect(view.result.current.session.model?.data).toHaveLength(1));
  return view;
}
async function fitted(res: ReflFitResult = fitResponse()) {
  vi.mocked(reflFit).mockResolvedValue(res);
  const view = await mountHook();
  await act(async () => {
    await view.result.current.fit.run();
  });
  expect(view.result.current.fit.result).not.toBeNull();
  return view;
}

beforeEach(() => {
  useReflWsLayout.setState({ tab: "sample", folded: false, width: 540 });
  vi.clearAllMocks();
  restoreResolve();
  usePendingOps.setState({ ops: [] });
  vi.mocked(reflPresets).mockResolvedValue({ presets: TEST_PRESETS });
  useReflWsLive.getState().clear();
  useReflWsSettings.getState().reset();
  useReflWorkspace.setState({ model: null, selectedLayerId: null, selectedSample: "S1" });
  useApp.setState({ datasets: [XRR], activeId: "xrr", status: "", fitOverlay: null, reflectivitySeed: null, plotWindows: [] });
});
afterEach(cleanup);

describe("what Run sends", () => {
  it("posts the parameters, the channel and the weighting; a dQ column wins over a constant resolution", async () => {
    await mountHook().then(async ({ result }) => {
      act(() => store().updateLayerParam(film().id, "thickness", { vary: true }));
      act(() => useReflWsSettings.getState().patch({ resolution: 0.03 })); // ignored: a dQ column is bound
      vi.mocked(reflFit).mockResolvedValue(fitResponse());
      await act(async () => {
        await result.current.fit.run();
      });
    });
    expect(reflFit).toHaveBeenCalledTimes(1);
    const [body, signal] = vi.mocked(reflFit).mock.calls[0];
    expect(signal).toBeInstanceOf(AbortSignal);
    expect(body.weighting).toBe("dr");
    expect(body.parameters.find((p) => p.name === "L1.thickness")).toEqual({ name: "L1.thickness", value: 200, vary: true, min: 100, max: 300, tie: null });
    expect(body.parameters.map((p) => p.name)).not.toContain("L0.thickness");
    const ch = body.channels[0];
    expect(ch.q).toEqual(Q);
    expect(ch.dr).toEqual(Q.map(() => 0.01));
    expect(ch.dq).toEqual(Q.map(() => 1e-4));
    expect(ch.resolution).toBeNull(); // never both dq and resolution
    expect(ch.spin).toBeNull();
  });

  it("an edit in the layer table is what the fit sends: the table and the request are one model", async () => {
    const { result } = await mountHook();
    act(() => store().updateLayerParam(film().id, "thickness", { value: 150 }));
    act(() => store().updateLayerParam(film().id, "sld", { value: 7e-5 }));
    vi.mocked(reflFit).mockResolvedValue(fitResponse());
    await act(async () => {
      await result.current.fit.run();
    });
    const sent = vi.mocked(reflFit).mock.calls[0][0].parameters;
    expect(sent.find((p) => p.name === "L1.thickness")?.value).toBe(150);
    expect(sent.find((p) => p.name === "L1.sld")?.value).toBe(7e-5);
  });

  it("shows the server's refusal with the layer's name where it named a value", async () => {
    vi.mocked(reflFit).mockRejectedValue(new Error("L1.msld has no effect on the model and cannot be fitted"));
    render(<Harness />);
    await waitFor(() => expect((screen.getByRole("button", { name: "Run fit" }) as HTMLButtonElement).disabled).toBe(false));
    fireEvent.click(screen.getByRole("button", { name: "Run fit" }));
    expect(await screen.findByRole("alert")).toHaveTextContent(/has no effect on the model and cannot be fitted/);
    expect(screen.getByRole("alert")).not.toHaveTextContent("L1.msld");
  });
});

describe("Cancel and the StatusBar", () => {
  it("registers a StatusBar op with the polled fraction; its Cancel aborts the run and the op ends", async () => {
    let report: ((f: number, m: string, s?: "pending" | "running") => void) | undefined;
    let seen: AbortSignal | undefined;
    vi.mocked(reflFit).mockImplementation((_body, signal, onProgress) => new Promise((_resolve, reject) => {
      seen = signal;
      report = onProgress;
      signal?.addEventListener("abort", () => reject(new DOMException("aborted", "AbortError")));
    }));
    render(<Harness />);
    await waitFor(() => expect((screen.getByRole("button", { name: "Run fit" }) as HTMLButtonElement).disabled).toBe(false));
    fireEvent.click(screen.getByRole("button", { name: "Run fit" }));
    await screen.findByRole("button", { name: "Cancel" });
    await waitFor(() => expect(report).toBeDefined());
    act(() => report!(0, "", "pending"));
    expect(usePendingOps.getState().ops[0].label).toBe("Reflectivity fit · queued");
    act(() => report!(0.25, "iteration 50 of at most 200"));
    const op = usePendingOps.getState().ops.find((o) => o.label.startsWith("Reflectivity fit"));
    expect(op?.label).toBe("Reflectivity fit 25% · iteration 50 of at most 200");
    act(() => op!.cancel!());
    await waitFor(() => expect(screen.getByRole("button", { name: "Run fit" })).toBeEnabled());
    expect(seen?.aborted).toBe(true);
    expect(usePendingOps.getState().ops).toHaveLength(0);
    expect(useApp.getState().status).toBe("reflectivity fit cancelled");
  });

  it("the Cancel button aborts the request and returns to idle without an error", async () => {
    let seen: AbortSignal | undefined;
    vi.mocked(reflFit).mockImplementation((_body, signal) => new Promise((_resolve, reject) => {
      seen = signal;
      signal?.addEventListener("abort", () => reject(new DOMException("aborted", "AbortError")));
    }));
    render(<Harness />);
    await waitFor(() => expect((screen.getByRole("button", { name: "Run fit" }) as HTMLButtonElement).disabled).toBe(false));
    fireEvent.click(screen.getByRole("button", { name: "Run fit" }));
    fireEvent.click(await screen.findByRole("button", { name: "Cancel" }));
    await waitFor(() => expect(screen.getByRole("button", { name: "Run fit" })).toBeEnabled());
    expect(seen?.aborted).toBe(true);
    expect(screen.queryByRole("alert")).toBeNull();
    expect(useApp.getState().status).toBe("reflectivity fit cancelled");
  });
});

describe("Apply to model", () => {
  it("writes the fitted values back; an SLD that moved is no longer its material's; scale comes along", async () => {
    const { result } = await fitted();
    act(() => result.current.session.applyToModel());
    expect(film()).toMatchObject({ thickness: { value: 187.5 }, roughness: { value: 15 } });
    expect(model().layers[2].sld.value).toBe(2.1e-5);
    expect(model().globals.scale.value).toBe(0.97);
    // the saved record keeps a material name only while its numbers are the material's
    expect(result.current.session.model?.layers[1].preset).toBe("Nickel");
  });

  it("refuses to apply to a stack whose layers moved (a removed layer): nothing lands on what is now the substrate", async () => {
    const { result } = await fitted();
    act(() => store().removeLayer(film().id)); // Air / Ni / Si -> Air / Si
    await waitFor(() => expect(result.current.fit.stale).toBe(true));
    const before = model();
    act(() => result.current.session.applyToModel());
    expect(model()).toBe(before);
    expect(result.current.fit.error).toMatch(/out of date/);
  });

  it("refuses to apply after a radiation switch (the presets would resolve to the other SLD)", async () => {
    const { result } = await fitted();
    const kept = film().thickness.value; // the fit wrote its own value when it finished
    act(() => result.current.session.setRadiation("neutron"));
    await waitFor(() => expect(result.current.fit.stale).toBe(true));
    act(() => result.current.session.applyToModel());
    expect(film().thickness.value).toBe(kept);
  });

  it("stays current after its own Apply, and an edit after the Apply makes it out of date", async () => {
    const { result } = await fitted();
    act(() => result.current.session.applyToModel());
    await waitFor(() => expect(result.current.fit.stale).toBe(false));
    act(() => store().setGlobal("scale", { vary: true }));
    await waitFor(() => expect(result.current.fit.stale).toBe(true));
  });
});

describe("a fit is out of date once anything it ran on moves", () => {
  it("a fresh fit is current, and a rename of the data set is not an input", async () => {
    const { result } = await fitted();
    expect(result.current.fit.stale).toBe(false);
    act(() => useApp.setState((s) => ({ datasets: s.datasets.map((d) => ({ ...d, name: "renamed.refl" })) })));
    expect(result.current.fit.stale).toBe(false);
  });

  it("a parameter, data setting or binding change marks it and withholds what would use it; undoing the change clears it", async () => {
    const { result } = await fitted();
    act(() => store().updateLayerParam(film().id, "thickness", { vary: true }));
    await waitFor(() => expect(result.current.fit.stale).toBe(true));
    expect(result.current.fit.addCurves()).toEqual([]);
    act(() => store().updateLayerParam(film().id, "thickness", { vary: false }));
    await waitFor(() => expect(result.current.fit.stale).toBe(false));
    act(() => useReflWsSettings.getState().patch({ weighting: "log" }));
    await waitFor(() => expect(result.current.fit.stale).toBe(true));
    act(() => useReflWsSettings.getState().patch({ weighting: "dr" }));
    await waitFor(() => expect(result.current.fit.stale).toBe(false));
    act(() => result.current.session.dataEdits.patchChannel(0, { drCol: null }));
    await waitFor(() => expect(result.current.fit.stale).toBe(true));
  });

  it("an edit to the bound data set's rows marks it", async () => {
    const { result } = await fitted();
    act(() => useApp.setState((s) => ({ datasets: s.datasets.map((d) => ({ ...d, excludedRows: [1] })) })));
    await waitFor(() => expect(result.current.fit.stale).toBe(true));
  });

  it("running again clears the mark", async () => {
    const { result } = await fitted();
    act(() => store().updateLayerParam(film().id, "thickness", { vary: true }));
    await waitFor(() => expect(result.current.fit.stale).toBe(true));
    await act(async () => {
      await result.current.fit.run();
    });
    expect(result.current.fit.stale).toBe(false);
  });

  it("forced race: a parameter edited while the fit runs leaves the landed fit out of date", async () => {
    let land!: (r: ReflFitResult) => void;
    let began!: () => void;
    const started = new Promise<void>((r) => { began = r; });
    vi.mocked(reflFit).mockImplementationOnce(() => { began(); return new Promise((r) => { land = r as never; }); });
    const { result } = await mountHook();
    let p!: Promise<void>;
    act(() => { p = result.current.fit.run(); });
    await started;
    act(() => store().updateLayerParam(film().id, "thickness", { vary: true }));
    await act(async () => {
      land(fitResponse());
      await p;
    });
    expect(result.current.fit.result).not.toBeNull();
    expect(result.current.fit.stale).toBe(true);
  });

  it("a lazy book is resolved before the run is stamped: the landed fit is current", async () => {
    makePending(XRR);
    const { result } = await fitted();
    expect(result.current.fit.stale).toBe(false);
  });
});

describe("the fit's curves", () => {
  it("adds fit curves and SLD profiles, and opens a log-Y plot of them", async () => {
    const { result } = await fitted();
    const before = useApp.getState().plotWindows.length;
    act(() => void result.current.fit.addCurves());
    act(() => result.current.session.run.openLogPlot());
    const added = useApp.getState().datasets.slice(1);
    expect(added.map((d) => d.data.labels)).toEqual([["R", "R fit", "residual", "dR"], ["SLD"]]);
    expect(added[0].data.values[0]).toEqual([1, 0.9, -10, 0.01]);
    const wins = useApp.getState().plotWindows;
    expect(wins).toHaveLength(before + 1);
    expect(wins[wins.length - 1]).toMatchObject({ datasetId: added[0].id, view: { yScale: "log" } });
  });
});
