// The data the workspace is bound to leave the library: another project is opened, or the data set is deleted. Every change goes
// through the real action of the app store (loadWorkspace, removeDatasets, addDataset, undo ...).

import { act, renderHook, waitFor } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";

import { reflFit, reflPresets } from "../../../lib/api/reflectivity";
import type { Dataset } from "../../../lib/types";
import { askConfirm } from "../../../store/confirmDialog";
import { useReflWorkspace } from "../../../store/reflWorkspace";
import { trashEntryId } from "../../../store/trash";
import { useApp } from "../../../store/useApp";
import { fitResponse, makeRecord, TEST_PRESETS, xrrDataset } from "../reflectivity/reflFit.testkit";
import { encodeRecord } from "../reflectivity/reflFitRecord";
import { useBoth } from "./reflWsHarness.testkit";
import { canUndo, resetUndoForTests, undo } from "./reflWsUndo";
import { useReflWsLive } from "./useReflWsLive";
import { useReflWsSettings } from "./useReflWsSettings";

vi.mock("uplot", async () => ({ default: (await import("../reflectivity/reflFit.testkit")).UPlotStub }));
vi.mock("../../../lib/api/reflectivity", () => ({ reflPresets: vi.fn(), reflSimulate: vi.fn(), reflSldProfile: vi.fn(), reflFit: vi.fn() }));
vi.mock("../../../store/confirmDialog", async (orig) => ({ ...(await orig<typeof import("../../../store/confirmDialog")>()), askConfirm: vi.fn(async () => true) }));

const OLD: Dataset[] = [xrrDataset("old-1"), xrrDataset("old-2")];
const model = () => useReflWorkspace.getState().model!;
const bound = () => [...new Set(model().data.map((d) => d.channel.datasetId))];
const app = () => useApp.getState();
const live = () => useReflWsLive.getState();
/** File > Open, as the app does it: the step for Undo, then the load. */
const openProject = (...datasets: Dataset[]) => {
  app().recordHistory("open workspace");
  app().loadWorkspace({ datasets, activeId: datasets[0]?.id ?? null });
};
const typeThickness = (v: number) => act(() => useReflWorkspace.getState().updateLayerParam(model().layers[1].id, "thickness", { value: v }));

async function fitted() {
  const view = renderHook(() => useBoth());
  await waitFor(() => expect(bound()).toEqual(["old-1"]));
  typeThickness(123);
  await act(() => view.result.current.session.run.run());
  expect(useReflWsLive.getState().result).not.toBeNull();
  return view;
}

beforeEach(() => {
  vi.clearAllMocks();
  vi.mocked(reflPresets).mockResolvedValue({ presets: TEST_PRESETS });
  vi.mocked(reflFit).mockResolvedValue(fitResponse());
  useReflWsLive.getState().clear();
  useReflWsLive.getState().set({ mixtureStash: null });
  useReflWsSettings.getState().reset();
  useReflWorkspace.setState({ model: null, selectedLayerId: null, selectedSample: "S1" });
  resetUndoForTests();
  useApp.setState({ datasets: OLD, activeId: "old-1", selectedIds: ["old-1"], status: "", history: [], future: [], reflectivitySeed: null, reflectivityFitRecordId: null, trash: [] });
});

const TEST_THICKNESS = 200; // the starter layer

describe("a fit that Undo put back is current only for its own values", () => {
  it("stays current when the window is closed and opened again, and so does a new fit after it", async () => {
    let view = await fitted();
    const reopen = async () => {
      view.unmount();
      view = renderHook(() => useBoth());
      await waitFor(() => expect(view.result.current.session.run.stale).toBe(false));
      await act(() => new Promise((r) => setTimeout(r, 50)));
      expect(view.result.current.session.run.stale).toBe(false);
    };
    typeThickness(555);
    expect(view.result.current.session.run.stale).toBe(true);
    act(() => void undo());
    expect(view.result.current.session.run.stale).toBe(false);
    await reopen();
    act(() => app().removeDatasets(["old-1"]));
    view.unmount();
    act(() => app().undo());
    await reopen();
    typeThickness(130);
    await act(() => view.result.current.session.run.run());
    await reopen();
  });

  it("an edit right after Undo makes it out of date", async () => {
    const view = await fitted();
    typeThickness(555);
    act(() => void undo());
    typeThickness(600);
    expect(view.result.current.session.run.stale).toBe(true);
    act(() => app().removeDatasets(["old-1"]));
    act(() => app().undo());
  });
});

describe("another project is opened", () => {
  it("also when the fitted data were deleted before and nothing is bound: the old layers, fit and Undo stay behind", async () => {
    const view = await fitted();
    view.unmount();
    app().removeDatasets(["old-1"]);
    const layers = model().layers.length;
    openProject(xrrDataset("new-1"));
    const other = renderHook(() => useBoth());
    await waitFor(() => expect(bound()).toEqual(["new-1"]));
    expect(model().layers[1].thickness.value).toBe(TEST_THICKNESS);
    expect(canUndo()).toBe(false);
    act(() => useReflWorkspace.getState().removeLayer(model().layers[1].id));
    other.unmount();
    app().undo(); // the opening
    expect(model().layers, "the change in the new project is not in the old one").toHaveLength(layers);
    app().undo(); // the deletion
    expect(bound()).toEqual(["old-1"]);
    expect(live().result).not.toBeNull();
  });

  it("the same project again after its fitted data were deleted and a layer was changed: that change and the Undo steps are kept", async () => {
    const view = await fitted();
    view.unmount();
    app().removeDatasets(["old-1"]);
    typeThickness(321);
    expect(bound()).toEqual([]);
    openProject(...OLD);
    renderHook(() => useBoth());
    await waitFor(() => expect(bound()).toEqual(["old-1"]));
    expect(model().layers[1].thickness.value).toBe(321);
    expect(canUndo()).toBe(true);
  });

  it("the same project again after its fitted data were deleted: the layers, the fit and the Undo steps are kept", async () => {
    const view = await fitted();
    const [thickness, steps] = [model().layers[1].thickness.value, canUndo()];
    view.unmount();
    app().removeDatasets(["old-1"]);
    openProject(...OLD);
    renderHook(() => useBoth());
    await waitFor(() => expect(bound()).toEqual(["old-1"]));
    expect(model().layers[1].thickness.value).toBe(thickness);
    expect(canUndo()).toBe(steps);
  });

  it("undone before the materials have loaded: the fit is current, for either Undo", async () => {
    const slow = () => vi.mocked(reflPresets).mockImplementationOnce(() => new Promise((r) => setTimeout(() => r({ presets: TEST_PRESETS }), 60)));
    const first = await fitted();
    first.unmount();
    openProject(xrrDataset("new-1"));
    slow();
    const second = renderHook(() => useBoth());
    act(() => app().undo());
    await act(() => new Promise((r) => setTimeout(r, 120)));
    expect(bound()).toEqual(["old-1"]);
    expect(second.result.current.session.run.stale).toBe(false);
    typeThickness(555);
    second.unmount();
    slow();
    const third = renderHook(() => useBoth());
    act(() => void undo());
    await act(() => new Promise((r) => setTimeout(r, 120)));
    expect(third.result.current.session.run.stale).toBe(false);
    typeThickness(556);
    expect(third.result.current.session.run.stale).toBe(true);
  });

  it("layers typed before any data were bound go along", async () => {
    useApp.setState({ datasets: [], activeId: null, selectedIds: [] });
    renderHook(() => useBoth());
    await waitFor(() => expect(model()).not.toBeNull());
    typeThickness(77);
    act(() => openProject(xrrDataset("new-1")));
    await waitFor(() => expect(bound()).toEqual(["new-1"]));
    expect(model().layers[1].thickness.value).toBe(77);
  });

  it("after Remove all, and undone again: the next file is bound to the kept layers and the old fit goes", async () => {
    await fitted();
    const thickness = model().layers[1].thickness.value;
    act(() => app().clearAll());
    act(() => openProject(xrrDataset("new-1")));
    act(() => app().undo());
    act(() => app().addDataset(xrrDataset("next")));
    await waitFor(() => expect(bound()).toEqual(["next"]));
    expect(model().layers[1].thickness.value).toBe(thickness);
    expect(live().result).toBeNull();
  });

  it("its active data are bound to the starting layers, and the old fit and Undo are gone", async () => {
    await fitted();
    act(() => openProject(xrrDataset("new-1")));
    await waitFor(() => expect(bound()).toEqual(["new-1"]));
    expect(model().layers[1].thickness.value).not.toBe(123);
    expect(live()).toMatchObject({ result: null, record: null });
    expect(canUndo()).toBe(false);
  });

  it("while the window was closed; undoing the opening puts the old setup back, fit and Undo steps included", async () => {
    const view = await fitted();
    typeThickness(124);
    await act(() => view.result.current.session.run.run());
    const [before, record] = [model(), live().record];
    view.unmount();
    openProject(xrrDataset("new-1"));
    const other = renderHook(() => useBoth());
    await waitFor(() => expect(bound()).toEqual(["new-1"]));
    expect(live().result).toBeNull();
    typeThickness(777);
    act(() => app().undo());
    await waitFor(() => expect(bound()).toEqual(["old-1"]));
    expect(model()).toEqual(before);
    expect(live().record).toBe(record);
    expect(other.result.current.session.run.stale).toBe(false);
    expect(canUndo()).toBe(true);
    act(() => app().redo());
    await waitFor(() => expect(bound()).toEqual(["new-1"]));
    expect(model().layers[1].thickness.value).toBe(777);
  });

  it("a fit that is running is stopped, and its answer is not shown in the new project", async () => {
    let done: ((r: ReturnType<typeof fitResponse>) => void) | null = null;
    vi.mocked(reflFit).mockImplementation(() => new Promise((r) => (done = r)));
    const view = renderHook(() => useBoth());
    await waitFor(() => expect(bound()).toEqual(["old-1"]));
    let running: Promise<void> = Promise.resolve();
    act(() => void (running = view.result.current.session.run.run()));
    await waitFor(() => expect(done).not.toBeNull());
    await act(async () => {
      openProject(xrrDataset("new-1"));
      done!(fitResponse());
      await running;
    });
    expect(live().result).toBeNull();
    expect(view.result.current.session.run.busy).toBe(false);
  });

  /** Reflectometry used in the first project and closed; the second project holds a fit of `fitted-1` and opens on another data set. */
  async function second(edited: boolean) {
    const view = renderHook(() => useBoth());
    await waitFor(() => expect(bound()).toEqual(["old-1"]));
    if (edited) typeThickness(123);
    view.unmount();
    const rec = makeRecord({ id: "saved" }, ["fitted-1"]);
    Object.assign(rec.request.channels[0], { rLabel: "Intensity", drLabel: "uncertainty" });
    rec.model.layers[1].thickness = 321;
    rec.request.parameters.find((p) => p.name === "L1.thickness")!.value = 321;
    openProject(xrrDataset("shown"), xrrDataset("fitted-1", { reflFits: [encodeRecord(rec)] }));
  }
  it.each([false, true])("a saved fit opened from there right away is what the workspace shows (old model edited: %s)", async (edited) => {
    await second(edited);
    app().openReflectivityFitRecord("saved");
    renderHook(() => useBoth());
    await waitFor(() => expect(bound()).toEqual(["fitted-1"]));
    await act(async () => { await Promise.resolve(); });
    expect(bound()).toEqual(["fitted-1"]);
    expect(model().layers[1].thickness.value).toBe(321);
  });
  it.each([false, true])("a film stack handed over right away is what the workspace shows, without a question (old model edited: %s)", async (edited) => {
    await second(edited);
    const layer = (name: string, thicknessA: number | null) => ({ name, thicknessA, sld: { xray: 4.5e-6, neutron: 4e-6, xrayAbs: 0 } });
    app().seedReflectivityLayer({ label: "film stack", stack: [layer("Gold", 777), layer("substrate", null)] });
    renderHook(() => useBoth());
    await waitFor(() => expect(bound()).toEqual(["shown"]));
    expect(model().layers.some((l) => l.thickness.value === 777)).toBe(true);
    expect(askConfirm).not.toHaveBeenCalled();
  });
  it("a layer from the SLD calculator is added to the new model", async () => {
    await second(true);
    app().seedReflectivityLayer({ sld: 7.77e-6, label: "calc" });
    renderHook(() => useBoth());
    await waitFor(() => expect(bound()).toEqual(["shown"]));
    expect(model().layers.map((l) => l.sld.value)).toContain(7.77e-6);
    expect(model().layers[1].thickness.value).not.toBe(123);
  });
});

describe("the bound data are deleted", () => {
  it("the typed layers stay, the fit goes, the active data set is bound; undoing the deletion puts all of it back", async () => {
    const view = await fitted();
    const [before, record] = [model(), live().record];
    act(() => app().removeDatasets(["old-1"]));
    await waitFor(() => expect(bound()).toEqual(["old-2"]));
    expect(model().layers[1].thickness.value).toBe(before.layers[1].thickness.value);
    expect(live().result).toBeNull();
    expect(app().status).toMatch(/removed from the library/);
    act(() => app().undo());
    await waitFor(() => expect(bound()).toEqual(["old-1"]));
    expect(model()).toEqual(before);
    expect(live().record).toBe(record);
    expect(view.result.current.session.run.stale).toBe(false);
    act(() => void undo());
    expect(model().layers[1].thickness.value).toBe(123); // the step before the fit
  });

  it("the only data set: the fit stays on show and says its data are gone; the next file is bound to the typed layers", async () => {
    useApp.setState({ datasets: [OLD[0]] });
    const view = await fitted();
    const before = model().layers[1].thickness.value;
    act(() => app().removeDatasets(["old-1"]));
    expect(live().result).not.toBeNull();
    expect(view.result.current.session.problems.join(" ")).toMatch(/not in the library any more/);
    act(() => app().addDataset(xrrDataset("next")));
    await waitFor(() => expect(bound()).toEqual(["next"]));
    expect(model().layers[1].thickness.value).toBe(before);
    expect(live().result).toBeNull();
  });

  it.each(["removeDatasets", "clearAll"] as const)("the only file is replaced while the window is closed (%s): the typed layers stay, and it is said", async (how) => {
    useApp.setState({ datasets: [OLD[0]] });
    const view = await fitted();
    act(() => useReflWorkspace.getState().addLayer(model().layers[1].id));
    const layers = model().layers;
    view.unmount();
    if (how === "clearAll") app().clearAll();
    else app().removeDatasets(["old-1"]);
    app().addDataset(xrrDataset("corrected"));
    renderHook(() => useBoth());
    await waitFor(() => expect(bound()).toEqual(["corrected"]));
    expect(model().layers).toEqual(layers);
    await waitFor(() => expect(app().status).toMatch(/removed from the library; its layers are kept/));
    act(() => app().undo());
    act(() => app().undo());
    await waitFor(() => expect(bound()).toEqual(["old-1"]));
    expect(model().layers).toEqual(layers);
  });

  /** Two data sets fitted together, the second with a thickness of its own (456); a third data set stands beside them. */
  async function two() {
    useApp.setState({ datasets: [...OLD, xrrDataset("other")] });
    const view = renderHook(() => useBoth());
    await waitFor(() => expect(bound()).toEqual(["old-1"]));
    act(() => view.result.current.session.dataEdits.addGroup({ files: [OLD[1]] } as never));
    act(() => useReflWorkspace.getState().updateLayerParam(model().layers[1].id, "thickness", { value: 456 }, "S2"));
    expect(model().layers[1].perSample.S2?.thickness?.value).toBe(456);
    return view;
  }
  const own = () => model().layers[1].perSample.S2?.thickness?.value;

  it("both data sets deleted and brought back: bound again, with the second one's own value and the Undo steps", async () => {
    await two();
    const before = model();
    act(() => app().removeDatasets(["old-1", "old-2"]));
    await waitFor(() => expect(bound()).toEqual(["other"]));
    expect(app().status).toMatch(/its layers are kept; Undo brings back the values of the other data sets/);
    act(() => app().undo());
    await waitFor(() => expect(bound()).toEqual(["old-1", "old-2"]));
    expect(model()).toEqual(before);
    act(() => void undo());
    expect(own()).toBeUndefined();
  });

  it("restored from Trash: bound again too", async () => {
    await two();
    const before = model();
    act(() => app().removeDatasets(["old-1", "old-2"]));
    await waitFor(() => expect(bound()).toEqual(["other"]));
    for (const e of [...app().trash]) await act(async () => void (await app().restoreFromTrash(trashEntryId(e))));
    await waitFor(() => expect(bound()).toEqual(["old-1", "old-2"]));
    expect(model()).toEqual(before);
  });

  it("one after the other, and brought back one after the other", async () => {
    await two();
    const before = model();
    act(() => app().removeDatasets(["old-1"]));
    act(() => app().removeDatasets(["old-2"]));
    await waitFor(() => expect(bound()).toEqual(["other"]));
    act(() => app().undo());
    act(() => app().undo());
    expect(model()).toEqual(before);
  });

  it("a layer typed after the deletion is not taken away when the data come back; Undo reaches the values from before", async () => {
    await two();
    act(() => app().removeDatasets(["old-1", "old-2"]));
    await waitFor(() => expect(bound()).toEqual(["other"]));
    typeThickness(999);
    act(() => app().undo());
    expect(bound()).toEqual(["other"]);
    expect(model().layers[1].thickness.value).toBe(999);
    act(() => void undo());
    act(() => void undo());
    expect(bound()).toEqual(["old-1", "old-2"]);
    expect(own()).toBe(456);
  });

  it("data chosen by the user after the deletion stay bound when the old ones come back", async () => {
    const view = await two();
    act(() => app().addDataset(xrrDataset("mine")));
    act(() => app().removeDatasets(["old-1", "old-2"]));
    await waitFor(() => expect(bound()).toHaveLength(1));
    act(() => view.result.current.session.dataEdits.pickDataset("mine"));
    act(() => app().undo());
    expect(bound()).toEqual(["mine"]);
    act(() => void undo());
    expect(own()).toBe(456);
  });

  it("one of two data sets: it is named and the run waits; the other stays bound", async () => {
    const view = await two();
    act(() => app().removeDatasets(["old-2"]));
    expect(bound()).toEqual(["old-1", "old-2"]);
    expect(own()).toBe(456);
    expect(view.result.current.session.problems.join(" ")).toMatch(/not in the library any more/);
  });
});

describe("the active data set was made by a fit", () => {
  const profile = (from: string): Dataset => {
    const d = xrrDataset("profile");
    return { ...d, data: { ...d.data, labels: ["SLD"], values: d.data.values.map((r) => [r[0]]), units: ["1/A^2"], metadata: { reflFit: { seq: 1, sourceIds: [from] } } } } as Dataset;
  };
  it("binds the data that were fitted, not the depth profile (the state a project has after Send to)", async () => {
    useApp.setState({ datasets: [...OLD, profile("old-2")], activeId: "profile" });
    renderHook(() => useBoth());
    await waitFor(() => expect(bound()).toEqual(["old-2"]));
  });
  it("binds nothing when those data are gone, and asks for data", async () => {
    useApp.setState({ datasets: [profile("gone")], activeId: "profile" });
    // The materials arrive late, so the message alone (it is there before the model) would not be enough to wait for.
    vi.mocked(reflPresets).mockImplementation(() => new Promise((done) => setTimeout(() => done({ presets: TEST_PRESETS }), 60)));
    const view = renderHook(() => useBoth());
    await waitFor(() => expect(useReflWorkspace.getState().model).not.toBeNull());
    await waitFor(() => expect(view.result.current.session.problems).toContain("Choose the data to fit."));
    expect(bound()).toEqual([]);
  });
});
