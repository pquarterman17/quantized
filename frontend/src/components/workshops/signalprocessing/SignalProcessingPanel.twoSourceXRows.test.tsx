// A cross-worksheet correlation in Signal Processing, the SECOND sheet's window beyond rows (owner decision 2026-12-13): an X span
// in that sheet's OWN X units and rows picked on it, with the first sheet left alone. Every test goes
// through the window's own controls: the first sheet's window is the shared "Signal range" section, the second's is the
// two boxes under "Row window of each worksheet". Sheet "scan" is y = 100 + x over 60 rows, "reference" is y = 500 + x over
// 80 rows, x = row; what the backend is sent is compared with the rows worked out here.

import type { ReactNode } from "react";
import { act, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";

import type { DataStruct, Dataset } from "../../../lib/types";
import { useAnalysisSelection } from "../../../store/analysisSelection";
import { useRangeEdges } from "../../../store/rangeEdges";
import { useSignalOperationSeed } from "../../../store/signalOperationSeed";
import { useApp } from "../../../store/useApp";
import SignalProcessingPanel from "./SignalProcessingPanel";

const { spectralMock, createSignalMock } = vi.hoisted(() => ({ spectralMock: vi.fn(), createSignalMock: vi.fn() }));
vi.mock("../../../lib/api", async (importOriginal) => ({ ...(await importOriginal<typeof import("../../../lib/api")>()), applyCorrections: vi.fn() }));
vi.mock("../../../lib/api/spectralWorkbench", () => ({ runSpectralWorkbench: spectralMock }));
vi.mock("../../../store/signalWorksheetCommand", () => ({ createSignalWorksheetFromApp: createSignalMock }));
vi.mock("../../overlays/ParamDialog", () => ({ askParams: vi.fn() }));
vi.mock("../../overlays/ToolWindow", () => ({
  default: ({ title, children }: { title: string; children: ReactNode }) => <section aria-label={title}>{children}</section>,
}));

const sheet = (id: string, name: string, n: number, base: number): Dataset => {
  const xs = Array.from({ length: n }, (_, i) => i);
  return { id, name, data: { time: xs, values: xs.map((x) => [base + x]), labels: ["v"], units: ["V"], metadata: { xUnit: "s" } } };
};
// "scan": x = row (0..59), y = 100 + x. "reference": x = 0.5 * row in eV (0..39.5 over 80 rows), y = 500 + row; so an X
// window [10, 20] on the reference is rows 20..40 (21 rows) and means nothing on the scan's own x.
const SCAN = sheet("scan", "scan", 60, 100);
const REF: Dataset = (() => {
  const rows = Array.from({ length: 80 }, (_, i) => i);
  return { id: "ref", name: "reference", data: { time: rows.map((i) => i * 0.5), values: rows.map((i) => [500 + i]), labels: ["v"], units: ["V"], metadata: { xUnit: "eV", x_column_name: "Energy" } } };
})();
const range = (a: number, b: number) => Array.from({ length: b - a + 1 }, (_, i) => a + i);
const sentTo = (arg: 0 | 4) => spectralMock.mock.calls.at(-1)![arg] as DataStruct;
const alerts = () => screen.getAllByRole("alert").map((a) => a.textContent).join(" | ");
const type = (name: string, value: string) => fireEvent.change(screen.getByLabelText(name), { target: { value } });

async function twoSheets() {
  render(<SignalProcessingPanel />);
  fireEvent.change(screen.getByLabelText("Operation"), { target: { value: "correlation" } });
  fireEvent.click(screen.getByLabelText("One column from each of two worksheets"));
  fireEvent.change(screen.getByLabelText("Second worksheet"), { target: { value: REF.id } });
  await screen.findByTestId("secondary-window");
  await waitFor(() => expect(screen.getByRole("button", { name: "Create worksheet" })).toBeEnabled());
}

beforeEach(() => {
  vi.clearAllMocks();
  useAnalysisSelection.setState({ toolId: null, selection: null, parked: {}, offeredRanges: {} });
  useRangeEdges.setState({ focused: null, byTool: {} });
  useSignalOperationSeed.setState({ op: null, nonce: 0 });
  spectralMock.mockImplementation(async () => ({ time: [0, 1], values: [[1], [0.5]], labels: ["corr"], units: [""], metadata: {} }));
  createSignalMock.mockResolvedValue(null);
  useApp.setState({
    datasets: [SCAN, REF], activeId: "scan", yKeys: [0], seriesOrder: null, xLim: null, plotTool: "pointer", signalProcessingOpen: true, history: [], future: [], selection: null,
  });
});

describe("second worksheet: an X window in its own units", () => {
  it("X 10 to 20 on the reference reads ITS rows 20..40, names the X column and unit, leaves the scan whole, and is recorded", async () => {
    await twoSheets();
    fireEvent.click(screen.getByRole("button", { name: "Second worksheet X values" }));
    expect(screen.getByText(/Second worksheet · X from \(Energy \(eV\)\)/)).toBeInTheDocument();
    type("Second worksheet X from", "10");
    type("Second worksheet X to", "20");
    await waitFor(() => expect(sentTo(4).time).toEqual(range(20, 40).map((i) => i * 0.5)));
    expect(sentTo(0).time).toHaveLength(60);
    expect(screen.getByTestId("second-window-status")).toHaveTextContent("Second worksheet reference: X 10 – 20 eV · 21 of 80 rows read");
    expect(screen.getByTestId("first-window-status")).toHaveTextContent("whole sheet · 60 of 60 rows read");
    createSignalMock.mockImplementation(async () => { // as the real command: the output is added, so active
      useApp.getState().addDataset({ id: "out", name: "out", data: SCAN.data });
      return "out";
    });
    fireEvent.click(screen.getByRole("button", { name: "Create worksheet" }));
    await waitFor(() => expect(useApp.getState()).toMatchObject({ activeId: "out", signalProcessingOpen: false }));
    const recipe = createSignalMock.mock.calls[0]![1] as { fitRange?: unknown; secondarySource: { fitRange: unknown } };
    expect(recipe.secondarySource.fitRange).toEqual({ x: [10, 20] });
    expect(recipe.fitRange).toBeUndefined();
  });

  it("an X window past the second sheet's data is refused by sheet name; a backwards or half-typed one with the reason", async () => {
    await twoSheets();
    fireEvent.click(screen.getByRole("button", { name: "Second worksheet X values" }));
    type("Second worksheet X from", "100");
    type("Second worksheet X to", "200");
    await waitFor(() => expect(alerts()).toMatch(/Second worksheet "reference"/));
    expect(screen.getByRole("button", { name: "Create worksheet" })).toBeDisabled();
    type("Second worksheet X to", "50");
    type("Second worksheet X from", "60");
    await waitFor(() => expect(alerts()).toContain("must have its first end (60) below its last (50)"));
    type("Second worksheet X to", "");
    await waitFor(() => expect(alerts()).toContain("Enter both ends of the second worksheet's X window"));
  });

  it("switching to rows clears the X boxes: a window is rows or X, never both", async () => {
    await twoSheets();
    fireEvent.click(screen.getByRole("button", { name: "Second worksheet X values" }));
    type("Second worksheet X from", "10");
    type("Second worksheet X to", "20");
    await waitFor(() => expect(sentTo(4).time).toHaveLength(21));
    fireEvent.click(screen.getByRole("button", { name: "Second worksheet rows" }));
    await waitFor(() => expect(sentTo(4).time).toHaveLength(80));
  });
});

describe("second worksheet: picked rows", () => {
  it("the rows selected on the reference are its window; rows selected on ANOTHER sheet are not offered", async () => {
    await twoSheets();
    expect(screen.getByRole("button", { name: "Use selected rows" })).toBeDisabled();
    act(() => { useApp.setState({ selection: { datasetId: "scan", rows: [1, 2] } }); });
    expect(screen.getByRole("button", { name: "Use selected rows" })).toBeDisabled();
    act(() => { useApp.setState({ selection: { datasetId: "ref", rows: [40, 3, 3, 17, 25, 26] } }); });
    fireEvent.click(screen.getByRole("button", { name: "Use the 5 selected rows" }));
    await waitFor(() => expect(sentTo(4).time).toEqual([3, 17, 25, 26, 40].map((i) => i * 0.5)));
    expect(sentTo(0).time).toHaveLength(60);
    expect(screen.getByTestId("second-window-status")).toHaveTextContent("Second worksheet reference: 5 picked rows · 5 of 80 rows read");
    createSignalMock.mockImplementation(async () => { // as the real command: the output is added, so active
      useApp.getState().addDataset({ id: "out", name: "out", data: SCAN.data });
      return "out";
    });
    fireEvent.click(screen.getByRole("button", { name: "Create worksheet" }));
    await waitFor(() => expect(useApp.getState()).toMatchObject({ activeId: "out", signalProcessingOpen: false }));
    expect((createSignalMock.mock.calls[0]![1] as { secondarySource: { fitRange: unknown } }).secondarySource.fitRange).toEqual({ rowIds: [3, 17, 25, 26, 40] });
  });

  it("picked rows combine with an X window; Clear picked rows returns to the window alone", async () => {
    await twoSheets();
    act(() => { useApp.setState({ selection: { datasetId: "ref", rows: [3, 21, 22, 23, 24, 25, 26, 70] } }); });
    fireEvent.click(screen.getByRole("button", { name: "Use the 8 selected rows" }));
    fireEvent.click(screen.getByRole("button", { name: "Second worksheet X values" }));
    type("Second worksheet X from", "10");
    type("Second worksheet X to", "20");
    await waitFor(() => expect(sentTo(4).time).toEqual([10.5, 11, 11.5, 12, 12.5, 13])); // the picked rows 21..26 inside X 10..20
    expect(screen.getByTestId("second-window-status")).toHaveTextContent("X 10 – 20 eV · 8 picked rows · 6 of 80 rows read");
    fireEvent.click(screen.getByRole("button", { name: "Clear picked rows" }));
    await waitFor(() => expect(sentTo(4).time).toHaveLength(21));
  });

  it("the second sheet's row count changing after the pick refuses by name, never reading other rows", async () => {
    await twoSheets();
    act(() => { useApp.setState({ selection: { datasetId: "ref", rows: [3, 4, 5, 6, 7] } }); });
    fireEvent.click(screen.getByRole("button", { name: "Use the 5 selected rows" }));
    await waitFor(() => expect(sentTo(4).time).toHaveLength(5));
    spectralMock.mockClear();
    act(() => { useApp.getState().insertRows("ref", 0, 2); });
    await waitFor(() => expect(alerts()).toMatch(/Second worksheet "reference": its rows changed after the 5 rows were picked/));
    expect(screen.getByRole("button", { name: "Create worksheet" })).toBeDisabled();
    expect(spectralMock).not.toHaveBeenCalled();
  });
});
