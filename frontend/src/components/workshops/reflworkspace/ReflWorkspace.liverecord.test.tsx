// (Ported from the old window's reflFitLiveRecord.test.) The live fit and the stored history stay
// in step: an undo that removes the live fit's record drops the live result, a
// fit is numbered from the library as it is when it returns, a fit whose
// datasets were all deleted stores nothing (not even an undo step), and a
// malformed stored history from a .dwk cannot break the next fit.

import { act, fireEvent, render, renderHook, screen, waitFor } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";

import { reflFit, reflPresets, type ReflFitResult } from "../../../lib/api/reflectivity";
import { parseWorkspace, serializeWorkspace } from "../../../lib/workspace";
import { useApp } from "../../../store/useApp";
import { recordsFor } from "../reflectivity/reflFitRecord";
import { fitResponse, TEST_PRESETS, xrrDataset } from "../reflectivity/reflFit.testkit";
import { useReflWorkspace } from "../../../store/reflWorkspace";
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

async function mountHook() {
  const view = renderHook(() => useBoth());
  await waitFor(() => expect(view.result.current.refl.presets).toHaveLength(TEST_PRESETS.length));
  await waitFor(() => expect(view.result.current.session.model?.data).toHaveLength(1));
  return view;
}

/** Start a fit whose response is released by the returned `finish`. */
async function startHeldFit() {
  let release: (r: ReflFitResult) => void = () => {};
  vi.mocked(reflFit).mockImplementationOnce(
    () =>
      new Promise<ReflFitResult>((resolve) => {
        release = resolve;
      }),
  );
  const view = await mountHook();
  let pending: Promise<void> = Promise.resolve();
  act(() => {
    pending = view.result.current.fit.run();
  });
  await waitFor(() => expect(view.result.current.fit.busy).toBe(true));
  const finish = async (res: ReflFitResult) => {
    await act(async () => {
      release(res);
      await pending;
    });
  };
  return { ...view, finish };
}

const realResolve = useApp.getState().resolveDataset;

beforeEach(() => {
  useReflWsLayout.setState({ tab: "sample", folded: false, width: 540 });
  vi.clearAllMocks();
  useReflWsLive.getState().clear();
  useReflWsSettings.getState().reset();
  useReflWorkspace.setState({ model: null, selectedLayerId: null, selectedSample: "S1" });
  vi.mocked(reflPresets).mockResolvedValue({ presets: TEST_PRESETS });
  useApp.setState({
    datasets: [xrrDataset("xrr")],
    activeId: "xrr",
    status: "",
    fitOverlay: null,
    reflectivitySeed: null,
    history: [],
    future: [],
    analysisResults: [],
    resolveDataset: realResolve,
  });
});

describe("the live fit and the stored history stay in step", () => {
  it("fit, fit again, Undo: the live #2 is dropped and the view falls back to the stored #1", async () => {
    vi.mocked(reflFit).mockResolvedValueOnce(fitResponse({ reduced_chi2: 3.5 }));
    vi.mocked(reflFit).mockResolvedValueOnce(fitResponse({ reduced_chi2: 1.02 }));
    render(<Harness />);
    await waitFor(() => expect((screen.getByRole("button", { name: "Run fit" }) as HTMLButtonElement).disabled).toBe(false));
    fireEvent.click(await screen.findByRole("button", { name: "Run fit" }));
    await waitFor(() => expect(screen.getByTestId("ws-objective").textContent).toBe("3.5"));
    fireEvent.click(screen.getByRole("button", { name: "Run fit" }));
    await waitFor(() => expect(screen.getByTestId("ws-objective").textContent).toBe("1.02"));
    expect(recordsFor(useApp.getState().datasets[0]).map((r) => r.seq)).toEqual([2, 1]);
    expect(useApp.getState().analysisResults).toHaveLength(2);

    act(() => useApp.getState().undo());
    expect(recordsFor(useApp.getState().datasets[0]).map((r) => r.seq)).toEqual([1]);
    expect(useApp.getState().analysisResults).toHaveLength(1);
    // No live result is left that could be taken for #1 or name a gone #2: no live actions (the live-only
    // "Open log-Y plot") and the saved #1 is on show as #1.
    await waitFor(() => expect(screen.queryByRole("button", { name: "Open log-Y plot" })).toBeNull());
    expect(screen.getByText(/Saved fit #1/)).toBeTruthy();
    expect(screen.getByTestId("ws-objective").textContent).toBe("3.5");
    const picker = screen.getByLabelText("Saved fits") as HTMLSelectElement;
    expect([...picker.options].map((o) => o.textContent?.slice(0, 2))).toEqual(["Th", "#1"]);
  });

  it("numbers a fit from the library as it is when the fit returns, past any fit curve's number", async () => {
    const { result, finish } = await startHeldFit();
    // While it runs, the curves of an earlier fit #4 of this dataset land.
    const base = xrrDataset("curve");
    const curve = { ...base, data: { ...base.data, metadata: { reflFit: { seq: 4, sourceIds: ["xrr"] } } } };
    act(() => useApp.setState((s) => ({ datasets: [...s.datasets, curve] })));
    await finish(fitResponse());
    expect(result.current.fit.liveRecord?.seq).toBe(5);
    expect(recordsFor(useApp.getState().datasets[0])[0].seq).toBe(5);
  });

  it("a fit whose dataset was deleted while it ran stores nothing and records no undo step", async () => {
    const { result, finish } = await startHeldFit();
    act(() => useApp.setState({ datasets: [] }));
    await finish(fitResponse());
    expect(result.current.fit.result).not.toBeNull();
    expect(result.current.fit.liveRecord).toBeNull();
    expect(useApp.getState().history.map((h) => h.label)).not.toContain("reflectivity fit");
  });

  it("record-less fit curves carry the fit's radiation, not one picked after it", async () => {
    const { result, finish } = await startHeldFit();
    expect(useReflWorkspace.getState().model?.radiation).toBe("xray");
    act(() => useApp.setState({ datasets: [] }));
    await finish(fitResponse());
    expect(result.current.fit.liveRecord).toBeNull();
    // Deliberately changed (lane WB5): the radiation was picked AFTER the fit
    // here, which moves the model the fit ran on, so the fit is out of date and
    // its curves are withheld rather than added beside the new radiation. They
    // are added while the fit is current, and carry the fit's own radiation.
    expect(result.current.fit.stale).toBe(false);
    let ids: string[] = [];
    act(() => {
      ids = result.current.fit.addCurves();
    });
    expect(ids.length).toBeGreaterThan(0);
    const added = useApp.getState().datasets.filter((d) => ids.includes(d.id));
    expect(added.map((d) => d.data.metadata.radiation)).toEqual(ids.map(() => "xray"));
    act(() => result.current.session.setRadiation("neutron"));
    expect(result.current.fit.stale).toBe(true);
  });

  it("a malformed stored history in a .dwk does not break the next fit", async () => {
    for (const junk of [{ "0": 1 }, "abc", 7]) {
      const doc = JSON.parse(serializeWorkspace({ datasets: [xrrDataset("xrr")] }));
      doc.datasets[0].reflFits = junk;
      const [reopened] = parseWorkspace(JSON.stringify(doc)).datasets;
      useApp.setState({ datasets: [reopened], activeId: "xrr" });
      vi.mocked(reflFit).mockResolvedValueOnce(fitResponse());
      const { result, unmount } = await mountHook();
      await act(async () => {
        await result.current.fit.run();
      });
      expect(result.current.fit.error).toBeNull();
      const record = result.current.fit.liveRecord;
      expect(record?.seq).toBe(1);
      expect(useApp.getState().datasets[0].reflFits).toHaveLength(1);
      expect(recordsFor(useApp.getState().datasets[0]).map((r) => r.id)).toEqual([record?.id]);
      unmount();
    }
  });
});
