// The Peak analyzer over a chosen range (range-peaks, owner decisions 2026-11-29), through the
// window's own controls. The x / y the finder and the model fit receive are compared with the subset
// worked out here from the data (the backend's answers on exactly such a subset are pinned against
// scipy in tests/test_range_core_scipy.py); the published table records the range and the exact rows.

import { act, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import type { Dataset } from "../../../lib/types";
import { peakDataFingerprint, peakTableMatchesData } from "../../../lib/peakTableFreshness";
import { useAnalysisSelection } from "../../../store/analysisSelection";
import { useRangeEdges } from "../../../store/rangeEdges";
import { useApp } from "../../../store/useApp";
import { modelFitResponse } from "./modelFit.testkit";
import PeakWizardPanel from "./PeakWizardPanel";

const { findMock, confirmMock } = vi.hoisted(() => ({ findMock: vi.fn(), confirmMock: vi.fn() }));
vi.mock("../../../lib/api/peaks", async (importOriginal) => ({
  ...(await importOriginal<typeof import("../../../lib/api/peaks")>()),
  findPeaks: findMock,
}));
vi.mock("../../../store/confirmDialog", async (importOriginal) => ({
  ...(await importOriginal<typeof import("../../../store/confirmDialog")>()),
  askConfirm: confirmMock,
}));

const N = 60;
const T = Array.from({ length: N }, (_, i) => i / 10);
const Y = Array.from({ length: N }, (_, i) => 0.2 + Math.exp(-((i - 20) ** 2) / 8) + 0.6 * Math.exp(-((i - 40) ** 2) / 8));
const ds: Dataset = { id: "d1", name: "scan", excludedRows: [25], data: { time: T, values: Y.map((v) => [v]), labels: ["I"], units: ["cts"], metadata: {} } };
const rowsIn = (lo: number, hi: number) => T.map((_, i) => i).filter((i) => i >= lo && i <= hi && i !== 25);

const header = () => screen.getByTestId("peakwizard-range");
const type = (name: string, value: string) => fireEvent.change(screen.getByLabelText(name), { target: { value } });
const step = (name: string) => fireEvent.click(screen.getByText(name, { selector: ".qzk-wizard-step" }));
const found = () => findMock.mock.calls.at(-1)![0] as { x: number[]; y: number[] };
let fitBodies: { x: number[]; y: number[] }[] = [];

beforeEach(() => {
  vi.clearAllMocks();
  fitBodies = [];
  localStorage.clear();
  useAnalysisSelection.setState({ toolId: null, selection: null, parked: {}, offeredRanges: {} });
  useRangeEdges.setState({ focused: null, byTool: {} });
  findMock.mockResolvedValue({
    peaks: [
      { center: 2, height: 1, bg: 0.2, fwhm: 0.5, prominence: 1, localSNR: 20, area: null },
      { center: 4, height: 0.6, bg: 0.2, fwhm: 0.5, prominence: 0.6, localSNR: 12, area: null },
    ],
    background: [],
  });
  useApp.setState({
    datasets: [ds], activeId: "d1", peakWizardOpen: true, xKey: null, yKeys: [0], seriesOrder: null, xLim: null, plotTool: "pointer", regionPicked: null,
    qfitRoi: null, qfitRoiFor: null, integral: null, selection: null,
    peakOverlay: null, baselineOverlay: null, fitOverlay: null, history: [], future: [],
  });
  vi.stubGlobal("fetch", (_url: string, init: RequestInit) => {
    fitBodies.push(JSON.parse(init.body as string) as { x: number[]; y: number[] });
    return Promise.resolve(new Response(JSON.stringify(modelFitResponse()), { status: 200, headers: { "Content-Type": "application/json" } }));
  });
});
afterEach(() => vi.unstubAllGlobals());

async function shown() {
  render(<PeakWizardPanel />);
  await screen.findByTestId("peakwizard-range");
}

describe("Peak analyzer over a chosen range", () => {
  it("starts on the whole data, and says so", async () => {
    await shown();
    expect(header()).toHaveTextContent("Peak range: all data");
    step("Find peaks");
    await waitFor(() => expect(screen.getAllByRole("checkbox", { name: /include peak/ })).toHaveLength(2));
    expect(found().x).toEqual(T.filter((_, i) => i !== 25));
  });

  it("never says all data while step 1 narrows the fit: the header carries the step-1 X range", async () => {
    await shown();
    expect(header()).toHaveTextContent("Peak range: all data");
    type("X range from", "2");
    type("X range to", "4");
    expect(header()).toHaveTextContent("Peak range: 2–4 (fit range, step ①)");
    expect(header()).not.toHaveTextContent("all data");
    expect(screen.getByLabelText("Analysis input")).toHaveTextContent("fit range 2–4");
  });

  it("a typed X range finds peaks on exactly the points inside it, the excluded row out", async () => {
    await shown();
    fireEvent.click(header());
    type("X from", "1");
    type("X to", "5");
    step("Find peaks");
    await waitFor(() => expect(screen.getAllByRole("checkbox", { name: /include peak/ })).toHaveLength(2));
    expect(found().x).toEqual(rowsIn(10, 50).map((r) => T[r]));
    expect(found().y).toEqual(rowsIn(10, 50).map((r) => Y[r]));
    expect(header()).toHaveTextContent("Peak range: X 1 – 5 (typed)");
  });

  it("a typed row range (1-based source rows) finds peaks on exactly those rows", async () => {
    await shown();
    fireEvent.click(header());
    fireEvent.click(screen.getByRole("button", { name: "Rows" }));
    type("Row from", "11");
    type("Row to", "51");
    step("Find peaks");
    await waitFor(() => expect(screen.getAllByRole("checkbox", { name: /include peak/ })).toHaveLength(2));
    expect(found().x).toEqual(rowsIn(10, 50).map((r) => T[r]));
  });

  it("a drag across the main plot is the range the wizard reads", async () => {
    await shown();
    fireEvent.click(header());
    fireEvent.click(screen.getByRole("button", { name: "Drag on plot" }));
    act(() => {
      useApp.getState().setRegionPicked({ x: [5, 1] });
      useApp.getState().setPlotTool("zoom");
    });
    expect(screen.getByLabelText("X from")).toHaveValue(1);
    step("Find peaks");
    await waitFor(() => expect(screen.getAllByRole("checkbox", { name: /include peak/ })).toHaveLength(2));
    expect(found().x).toEqual(rowsIn(10, 50).map((r) => T[r]));
    expect(header()).toHaveTextContent("(dragged)");
  });

  it("refuses a range with too few points, never widening to the whole data", async () => {
    await shown();
    fireEvent.click(header());
    type("X from", "1");
    type("X to", "1.2");
    expect(await screen.findByText(/The peak range holds 3 points, fewer than the 5 the analysis needs/, { selector: "span" })).toBeTruthy();
    expect(findMock).not.toHaveBeenCalled();
  });

  it("the model fit runs on the subset and the published table records the range and the exact rows", async () => {
    await shown();
    fireEvent.click(header());
    type("X from", "1");
    type("X to", "5");
    step("Find peaks");
    await waitFor(() => expect(screen.getAllByRole("checkbox", { name: /include peak/ })).toHaveLength(2));
    step("Fit & review");
    await screen.findByLabelText("fit metrics");
    expect(fitBodies.at(-1)!.x).toEqual(rowsIn(10, 50).map((r) => T[r]));
    fireEvent.click(screen.getByRole("button", { name: "Publish to peak table" }));
    await screen.findByText(/published 2 peaks/);
    const table = useApp.getState().datasets[0]!.peakTable!;
    expect(table.provenance.fitRange).toEqual({ x: [1, 5] });
    expect(table.provenance.rowIds).toEqual(rowsIn(10, 50));
    // The table still describes exactly the rows it was fitted on.
    expect(table.provenance.fingerprint).toBe(peakDataFingerprint(ds, rowsIn(10, 50)));
    expect(peakTableMatchesData(table, useApp.getState().datasets[0]!)).toBe(true);
  });

  it("a fit over the whole data records no range and no rows, as before", async () => {
    await shown();
    step("Find peaks");
    await waitFor(() => expect(screen.getAllByRole("checkbox", { name: /include peak/ })).toHaveLength(2));
    step("Fit & review");
    await screen.findByLabelText("fit metrics");
    fireEvent.click(screen.getByRole("button", { name: "Publish to peak table" }));
    await screen.findByText(/published 2 peaks/);
    const prov = useApp.getState().datasets[0]!.peakTable!.provenance;
    expect(prov.fitRange).toBeUndefined();
    expect(prov.rowIds).toBeUndefined();
  });

  it("draws the range's edge lines for this window, and removes them on close", async () => {
    const view = render(<PeakWizardPanel />);
    await screen.findByTestId("peakwizard-range");
    fireEvent.click(header());
    type("X from", "1");
    type("X to", "5");
    expect(useRangeEdges.getState().byTool.peakwizard?.lines.map((l) => l.value)).toEqual([1, 5]);
    view.unmount();
    expect(useRangeEdges.getState().byTool.peakwizard).toBeUndefined();
  });

  it("an unfocused window keeps its range and its inputs: another tool taking the slot finds nothing again", async () => {
    await shown();
    fireEvent.click(header());
    type("X from", "1");
    type("X to", "5");
    step("Find peaks");
    await waitFor(() => expect(screen.getAllByRole("checkbox", { name: /include peak/ })).toHaveLength(2));
    const calls = findMock.mock.calls.length;
    const item = { ...useAnalysisSelection.getState().selection!.items[0]!, range: { lo: 2, hi: 3, source: "typed" as const } };
    act(() => {
      useAnalysisSelection.getState().setSelection("peaks", { version: 1, source: "tool-default", createdAt: "", items: [item] } as never);
    });
    expect(useAnalysisSelection.getState().toolId).toBe("peaks");
    expect(header()).toHaveTextContent("Peak range: X 1 – 5");
    expect(screen.getAllByRole("checkbox", { name: /include peak/ })).toHaveLength(2);
    expect(findMock).toHaveBeenCalledTimes(calls);
  });
});
