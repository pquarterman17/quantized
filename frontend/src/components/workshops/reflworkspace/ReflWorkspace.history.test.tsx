// A finished fit is a durable record: stored on its dataset, shown again when the workspace reopens,
// picked from the history, applied behind the stack guard, restored as a setup, named into the library
// and sent to the report. (Ported from the old window's useReflFitHistory.test, which drove the legacy
// fit view; the history hook itself is unchanged.)

import { act, cleanup, fireEvent, render, renderHook, screen, waitFor } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { reflFit, reflPresets } from "../../../lib/api/reflectivity";
import { reportEmit } from "../../../lib/api/report";
import { useReflWorkspace } from "../../../store/reflWorkspace";
import { useApp } from "../../../store/useApp";
import { fitResponse, makeRecord, TEST_PRESETS, xrrDataset } from "../reflectivity/reflFit.testkit";
import { encodeRecord, recordsFor } from "../reflectivity/reflFitRecord";
import { Harness, useBoth } from "./reflWsHarness.testkit";
import { useReflWsLive } from "./useReflWsLive";
import { useReflWsSettings } from "./useReflWsSettings";
import { useReflWsLayout } from "../../../store/reflWsLayout";

vi.mock("uplot", async () => ({ default: (await import("../reflectivity/reflFit.testkit")).UPlotStub }));
vi.mock("../../../lib/api/reflectivity", () => ({
  reflPresets: vi.fn(),
  reflSimulate: vi.fn(),
  reflSldProfile: vi.fn(),
  reflFit: vi.fn(),
}));
vi.mock("../../../lib/api/report", () => ({ reportEmit: vi.fn() }));

const model = () => useReflWorkspace.getState().model!;
const film = () => model().layers[1];

async function mountHook() {
  const view = renderHook(() => useBoth());
  await waitFor(() => expect(view.result.current.refl.presets).toHaveLength(TEST_PRESETS.length));
  await waitFor(() => expect(view.result.current.session.model?.data).toHaveLength(1));
  return view;
}

/** Run one fit through a fresh workspace, then close it (the app forgets the live fit; the record stays on the dataset). */
async function fitOnce(res = fitResponse(), setup?: () => void) {
  vi.mocked(reflFit).mockResolvedValueOnce(res);
  const view = await mountHook();
  if (setup) act(setup);
  await act(async () => {
    await view.result.current.fit.run();
  });
  const record = view.result.current.fit.liveRecord;
  view.unmount();
  useReflWsLive.getState().clear();
  useReflWorkspace.setState({ model: null, selectedLayerId: null, selectedSample: "S1" });
  return record;
}

const realResolve = useApp.getState().resolveDataset;

beforeEach(() => {
  useReflWsLayout.setState({ tab: "sample", folded: false, width: 540 });
  vi.clearAllMocks();
  vi.mocked(reflPresets).mockResolvedValue({ presets: TEST_PRESETS });
  vi.mocked(reportEmit).mockImplementation(async (body) => ({ report: { title: body.title ?? "", sections: [], source_refs: body.source_refs ?? [] } }));
  useReflWsLive.getState().clear();
  useReflWsSettings.getState().reset();
  useReflWorkspace.setState({ model: null, selectedLayerId: null, selectedSample: "S1" });
  useApp.setState({
    datasets: [xrrDataset("xrr", { workbookId: "wb-x" })],
    activeId: "xrr",
    status: "",
    fitOverlay: null,
    reflectivitySeed: null,
    reflectivityFitRecordId: null,
    stageTab: "reflectometry",
    reports: [],
    analysisResults: [],
    resolveDataset: realResolve,
  });
});
afterEach(() => cleanup());

describe("a finished fit is stored and restored", () => {
  it("stores the record on its dataset: request, bindings, model snapshot and result", async () => {
    const record = await fitOnce(fitResponse(), () => {
      useReflWorkspace.getState().updateLayerParam(film().id, "thickness", { vary: true });
      useReflWsSettings.getState().patch({ qMin: 0.015 });
    });
    const [saved] = recordsFor(useApp.getState().datasets[0]);
    expect(saved).toEqual(record);
    expect(saved.version).toBe(1); // one sample, no constraint: written exactly as it always was
    expect(saved.seq).toBe(1);
    expect(saved.id).toMatch(/^rfit-/);
    expect(saved.request.parameters.find((p) => p.name === "L1.thickness")).toEqual({ name: "L1.thickness", value: 200, vary: true, min: 100, max: 300, tie: null });
    expect(saved.request.channels[0]).toMatchObject({ datasetId: "xrr", rCol: 0, drCol: 1, dqCol: 2, rLabel: "Intensity", drLabel: "uncertainty", dqLabel: "resolution" });
    expect(saved.request.settings.qMin).toBe(0.015);
    expect(saved.model.layers.map((l) => l.preset)).toEqual(["Air / Vacuum", "Nickel", "Silicon"]);
    expect(saved.result.objective).toEqual({ label: "reduced χ²", value: 1.25 });
    expect(saved.result.parameters[1].stderr).toBeNull();
    expect("curves" in saved.result).toBe(false);
    expect(useApp.getState().analysisResults).toEqual([
      expect.objectContaining({
        producer: { id: "reflectivity-fit", label: "Reflectivity Fit", version: 1 },
        settingsRef: { datasetId: "xrr", field: "reflFits", recordId: saved.id, fingerprint: expect.stringMatching(/^reflFits:/) },
      }),
    ]);
  });

  it("reopening the workspace shows the saved result: table, objective, a parameter on a bound, its error", async () => {
    await fitOnce();
    render(<Harness />);
    expect(await screen.findByText(/Saved fit #1/)).toBeTruthy();
    expect((await screen.findByTestId("ws-objective")).textContent).toBe("1.25");
    fireEvent.click(screen.getByRole("button", { name: "Details" }));
    expect(screen.getAllByTestId("ws-param-err").some((e) => /0\.8/.test(e.textContent ?? ""))).toBe(true);
    expect(screen.getByText(/at a bound/)).toBeTruthy();
    expect(screen.getByRole("button", { name: "Restore setup" })).toBeTruthy();
  });

  it("the history picker lists every fit newest first and shows the one picked", async () => {
    await fitOnce(fitResponse({ reduced_chi2: 3.5 }));
    await fitOnce(fitResponse({ reduced_chi2: 1.02 }));
    render(<Harness />);
    const picker = (await screen.findByLabelText("Saved fits")) as HTMLSelectElement;
    expect([...picker.options].map((o) => o.textContent?.slice(0, 2))).toEqual(["Th", "#2", "#1"]); // "The table's values" first: a saved fit is drawn when it is picked
    expect(screen.getByTestId("ws-objective").textContent).toBe("1.02");
    const first = recordsFor(useApp.getState().datasets[0])[1];
    fireEvent.change(picker, { target: { value: first.id } });
    expect(screen.getByTestId("ws-objective").textContent).toBe("3.5");
  });

  it("opens the exact saved fit requested by an Analysis Result", async () => {
    await fitOnce(fitResponse({ reduced_chi2: 3.5 }));
    await fitOnce(fitResponse({ reduced_chi2: 1.02 }));
    const older = recordsFor(useApp.getState().datasets[0])[1];
    useApp.setState({ reflectivityFitRecordId: older.id });
    render(<Harness />);
    await waitFor(() => expect((screen.getByLabelText("Saved fits") as HTMLSelectElement).value).toBe(older.id));
    expect(screen.getByTestId("ws-objective").textContent).toBe("3.5");
    expect(useApp.getState().reflectivityFitRecordId).toBeNull();
  });

  it("rebinds an already-open workspace before consuming a fit request from another dataset", async () => {
    const first = makeRecord({ id: "fit-a", seq: 1 }, ["a"]);
    const second = makeRecord({ id: "fit-b", seq: 4 }, ["b"]);
    useApp.setState({ datasets: [xrrDataset("a", { reflFits: [encodeRecord(first)] }), xrrDataset("b", { reflFits: [encodeRecord(second)] })], activeId: "a", reflectivityFitRecordId: null });
    render(<Harness />);
    expect(await screen.findByLabelText("Saved fits")).toHaveValue(""); // nothing picked: the plots draw the table's values
    act(() => {
      useApp.getState().setActive("b");
      useApp.getState().openReflectivityFitRecord("fit-b");
    });
    await waitFor(() => expect(screen.getByLabelText("Saved fits")).toHaveValue("fit-b"));
    expect(useApp.getState().reflectivityFitRecordId).toBeNull();
    expect(screen.getByText(/Saved fit #4/)).toBeTruthy();
  });

  it("flags a saved fit whose second channel's dataset has since been deleted", async () => {
    const rec = makeRecord({}, ["xrr", "gone"]);
    useApp.setState({ datasets: [xrrDataset("xrr", { reflFits: [encodeRecord(rec)] })] });
    render(<Harness />);
    expect((await screen.findByRole("alert")).textContent).toMatch(/channel 2: its dataset "gone.refl" is no longer in the library/);
  });
});

describe("a saved fit's actions", () => {
  it("Apply to model is guarded against a radiation switch and a changed stack, and works after Restore setup", async () => {
    await fitOnce();
    render(<Harness />);
    const apply = async () => (await screen.findByRole("button", { name: "Apply to model" })) as HTMLButtonElement;
    expect((await apply()).disabled).toBe(false);

    const goTo = (name: "Data" | "Sample"): void => void fireEvent.click(screen.getByRole("tab", { name }));
    goTo("Data");
    fireEvent.click(screen.getByRole("radio", { name: "Neutron" }));
    goTo("Sample");
    expect((await apply()).disabled).toBe(true);
    expect(screen.getByText(/Apply is unavailable: the radiation changed/)).toBeTruthy();
    expect(film().thickness.value).toBe(200);

    goTo("Data");
    fireEvent.click(screen.getByRole("radio", { name: "X-ray" }));
    goTo("Sample");
    act(() => useReflWorkspace.getState().removeLayer(film().id));
    await waitFor(() => expect(screen.getByText(/Apply is unavailable: the layer stack changed/)).toBeTruthy());

    // Restoring the setup brings back the stack the fit ran on, and then the fitted values apply.
    fireEvent.click(screen.getByRole("button", { name: "Restore setup" }));
    await waitFor(() => expect(model().layers.map((l) => l.preset)).toEqual(["Air / Vacuum", "Nickel", "Silicon"]));
    expect((await apply()).disabled).toBe(false);
    fireEvent.click(await apply());
    expect(film()).toMatchObject({ preset: "Nickel", thickness: { value: 187.5 }, roughness: { value: 15 } });
    expect(model().globals.scale.value).toBe(0.97);
  });

  it("Restore setup loads the saved parameters, bindings and data settings", async () => {
    await fitOnce(fitResponse(), () => {
      useReflWorkspace.getState().updateLayerParam(film().id, "thickness", { vary: true, min: 150, max: 250 });
      useReflWorkspace.getState().setGlobal("scale", { vary: true });
      useReflWsSettings.getState().patch({ qMin: 0.015, weighting: "log" });
    });
    render(<Harness />);
    await screen.findByRole("button", { name: "Restore setup" });
    expect(useReflWsSettings.getState().settings.qMin).toBeNull();
    expect(film().thickness.vary).toBe(false);
    fireEvent.click(screen.getByRole("button", { name: "Restore setup" }));
    await waitFor(() => expect(useReflWsSettings.getState().settings).toMatchObject({ qMin: 0.015, weighting: "log" }));
    expect(film().thickness).toMatchObject({ vary: true, min: 150, max: 250 });
    expect(model().globals.scale.vary).toBe(true);
    expect(model().data.map((d) => d.channel)).toEqual([{ datasetId: "xrr", rCol: 0, drCol: 1, dqCol: 2, dqIsFwhm: false, spin: "none" }]);
  });

  it("claims a verdict only while the table holds the fit's own values", async () => {
    await fitOnce();
    render(<Harness />);
    const chip = () => screen.getByTestId("ws-status-chip");
    fireEvent.click(await screen.findByRole("button", { name: "Restore setup" }));
    await waitFor(() => expect(chip().textContent).toContain("Starting values"));
    expect(film().thickness.value).toBe(200);
    fireEvent.click(screen.getByRole("button", { name: "Apply to model" }));
    await waitFor(() => expect(chip().textContent).toContain("Converged"));
    act(() => useReflWorkspace.getState().updateLayerParam(film().id, "thickness", { value: 111 }));
    await waitFor(() => expect(chip().textContent).toContain("Not fitted"));
  });

  it("Add to report sends the saved result through the report emitter", async () => {
    await fitOnce();
    render(<Harness />);
    fireEvent.click(await screen.findByRole("button", { name: "Add to report" }));
    await waitFor(() => expect(useApp.getState().reports).toHaveLength(1));
    const entry = useApp.getState().reports[0];
    expect(entry.name).toBe("Reflectivity fit #1 — film.refl");
    expect(entry.datasetId).toBe("xrr");
    const body = vi.mocked(reportEmit).mock.calls[0][0];
    expect(body.kind).toBe("refl_fit");
    expect(body.source_refs).toEqual([{ kind: "dataset", id: "xrr", name: "film.refl" }]);
    expect((body.result as { objective: unknown }).objective).toEqual({ label: "reduced χ²", value: 1.25 });
  });
});

describe("a live fit", () => {
  it("adds fit curves named for the fit, placed with the source and pointing back at the record", async () => {
    vi.mocked(reflFit).mockResolvedValue(fitResponse());
    const { result } = await mountHook();
    await act(async () => {
      await result.current.fit.run();
    });
    const record = result.current.fit.liveRecord!;
    act(() => void result.current.fit.addCurves());
    const added = useApp.getState().datasets.slice(1);
    expect(added.map((d) => d.name)).toEqual(["film.refl — refl fit #1 model", "film.refl — refl fit #1 SLD"]);
    for (const d of added) {
      expect(d.workbookId).toBe("wb-x");
      expect(d.data.metadata).toMatchObject({ source: "reflectivity-fit", reflFit: { fitId: record.id, seq: 1, sourceIds: ["xrr"], sourceNames: ["film.refl"] } });
      expect(d.derivedFrom).toBeUndefined(); // never a recalc-graph edge
    }
    await act(async () => {
      await result.current.fit.run();
    });
    act(() => void result.current.fit.addCurves());
    expect(useApp.getState().datasets.at(-2)?.name).toBe("film.refl — refl fit #2 model");
  });

  it("stays the result on show until another saved fit is picked", async () => {
    await fitOnce(fitResponse({ reduced_chi2: 3.5 }));
    vi.mocked(reflFit).mockResolvedValue(fitResponse({ reduced_chi2: 1.02 }));
    render(<Harness />);
    expect((await screen.findByTestId("ws-objective")).textContent).toBe("3.5");
    await waitFor(() => expect((screen.getByRole("button", { name: "Run fit" }) as HTMLButtonElement).disabled).toBe(false));
    fireEvent.click(screen.getByRole("button", { name: "Run fit" }));
    // Wait for the new result itself: the saved fit's buttons are still up while the fit runs.
    await waitFor(() => expect(screen.getByTestId("ws-objective").textContent).toBe("1.02"));
    expect(screen.getByRole("button", { name: "Send to" })).toBeTruthy(); // the live result's actions
    expect(screen.queryByText(/Saved fit #/)).toBeNull();
    const older = recordsFor(useApp.getState().datasets[0])[1];
    fireEvent.change(screen.getByLabelText("Saved fits"), { target: { value: older.id } });
    expect(screen.getByText(/Saved fit #1/)).toBeTruthy();
    expect(screen.getByTestId("ws-objective").textContent).toBe("3.5");
  });
});
