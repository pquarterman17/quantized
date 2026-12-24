// The data the workspace is bound to leave the library: another project is opened, or the data set is deleted.

import { act, renderHook, waitFor } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";

import { reflFit, reflPresets } from "../../../lib/api/reflectivity";
import type { Dataset } from "../../../lib/types";
import { useReflWorkspace } from "../../../store/reflWorkspace";
import { useApp } from "../../../store/useApp";
import { fitResponse, TEST_PRESETS, xrrDataset } from "../reflectivity/reflFit.testkit";
import { useBoth } from "./reflWsHarness.testkit";
import { canUndo, resetUndoForTests } from "./reflWsUndo";
import { useReflWsLive } from "./useReflWsLive";
import { useReflWsSettings } from "./useReflWsSettings";

vi.mock("uplot", async () => ({ default: (await import("../reflectivity/reflFit.testkit")).UPlotStub }));
vi.mock("../../../lib/api/reflectivity", () => ({ reflPresets: vi.fn(), reflSimulate: vi.fn(), reflSldProfile: vi.fn(), reflFit: vi.fn() }));

const OLD: Dataset[] = [xrrDataset("old-1"), xrrDataset("old-2")];
const model = () => useReflWorkspace.getState().model!;
const bound = () => [...new Set(model().data.map((d) => d.channel.datasetId))];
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
  resetUndoForTests();
  vi.mocked(reflPresets).mockResolvedValue({ presets: TEST_PRESETS });
  vi.mocked(reflFit).mockResolvedValue(fitResponse());
  useReflWsLive.getState().clear();
  useReflWsSettings.getState().reset();
  useReflWorkspace.setState({ model: null, selectedLayerId: null, selectedSample: "S1" });
  useApp.setState({ datasets: OLD, activeId: "old-1", status: "" });
});

describe("the bound data leave the library", () => {
  it("another project: its active data are bound to the starting layers, and the old fit and Undo are gone", async () => {
    await fitted();
    act(() => useApp.setState({ datasets: [xrrDataset("new-1")], activeId: "new-1" }));
    await waitFor(() => expect(bound()).toEqual(["new-1"]));
    expect(model().layers[1].thickness.value).not.toBe(123);
    expect(useReflWsLive.getState()).toMatchObject({ result: null, record: null });
    expect(canUndo()).toBe(false);
  });

  it("another project opened while the window was closed", async () => {
    const view = await fitted();
    view.unmount();
    useApp.setState({ datasets: [xrrDataset("new-1")], activeId: "new-1" });
    renderHook(() => useBoth());
    await waitFor(() => expect(bound()).toEqual(["new-1"]));
    expect(useReflWsLive.getState().result).toBeNull();
  });

  it("the data set was deleted: the typed layers stay, the fit goes, the active data set is bound", async () => {
    await fitted();
    const before = model().layers[1].thickness.value;
    act(() => useApp.setState({ datasets: [OLD[1]], activeId: "old-2" }));
    await waitFor(() => expect(bound()).toEqual(["old-2"]));
    expect(model().layers[1].thickness.value).toBe(before);
    expect(useReflWsLive.getState().result).toBeNull();
    expect(useApp.getState().status).toMatch(/removed from the library/);
  });

  it("the only data set was deleted: the fit stays on show and says its data are gone; the next file is bound to the typed layers", async () => {
    const view = await fitted();
    const before = model().layers[1].thickness.value;
    act(() => useApp.setState({ datasets: [], activeId: null }));
    expect(useReflWsLive.getState().result).not.toBeNull();
    expect(view.result.current.session.problems.join(" ")).toMatch(/not in the library any more/);
    act(() => useApp.setState({ datasets: [xrrDataset("next")], activeId: "next" }));
    await waitFor(() => expect(bound()).toEqual(["next"]));
    expect(model().layers[1].thickness.value).toBe(before);
    expect(useReflWsLive.getState().result).toBeNull();
  });

  it("one of two data sets was deleted: it is named and the run waits; the other stays bound", async () => {
    const view = renderHook(() => useBoth());
    await waitFor(() => expect(bound()).toEqual(["old-1"]));
    act(() => view.result.current.session.dataEdits.addGroup({ files: [OLD[1]] } as never));
    expect(bound()).toEqual(["old-1", "old-2"]);
    act(() => useApp.setState({ datasets: [OLD[0]] }));
    expect(bound()).toEqual(["old-1", "old-2"]);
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
