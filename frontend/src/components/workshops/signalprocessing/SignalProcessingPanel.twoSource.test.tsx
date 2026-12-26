// A cross-worksheet correlation in Signal Processing: ONE ROW WINDOW PER SHEET (owner decision 2026-12-13). Every test goes
// through the window's own controls: the first sheet's window is the shared "Signal range" section, the second's is the
// two boxes under "Window of each worksheet". Sheet "scan" is y = 100 + x over 60 rows, "reference" is y = 500 + x over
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
const SCAN = sheet("scan", "scan", 60, 100);
const REF = sheet("ref", "reference", 80, 500);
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
  await waitFor(() => expect(screen.getByRole("button", { name: "Create worksheet" })).toBeEnabled()); // the first preview has resolved
}

beforeEach(() => {
  vi.clearAllMocks();
  useAnalysisSelection.setState({ toolId: null, selection: null, parked: {}, offeredRanges: {} });
  useRangeEdges.setState({ focused: null, byTool: {} });
  useSignalOperationSeed.setState({ op: null, nonce: 0 });
  spectralMock.mockImplementation(async () => ({ time: [0, 1], values: [[1], [0.5]], labels: ["corr"], units: [""], metadata: {} }));
  createSignalMock.mockResolvedValue(null);
  useApp.setState({
    datasets: [SCAN, REF], activeId: "scan", yKeys: [0], seriesOrder: null, xLim: null, plotTool: "pointer", signalProcessingOpen: true, history: [], future: [],
  });
});

describe("Signal Processing, cross-worksheet correlation: a row window per sheet", () => {
  it("starts with no window on either sheet, and the status lines say whole sheet for both", async () => {
    await twoSheets();
    expect(sentTo(0).time).toHaveLength(60);
    expect(sentTo(4).time).toHaveLength(80);
    expect(screen.getByTestId("first-window-status")).toHaveTextContent("First worksheet scan: whole sheet · 60 of 60 rows read");
    expect(screen.getByTestId("second-window-status")).toHaveTextContent("Second worksheet reference: whole sheet · 80 of 80 rows read");
  });

  it("the second sheet's typed rows (1-based) are the rows sent for it, and the first sheet stays whole", async () => {
    await twoSheets();
    type("Second worksheet first row", "31");
    type("Second worksheet last row", "50");
    await waitFor(() => expect(sentTo(4).time).toEqual(range(30, 49)));
    expect(sentTo(4).values.map((r) => r[0])).toEqual(range(30, 49).map((x) => 500 + x));
    expect(sentTo(0).time).toHaveLength(60);
    expect(screen.getByTestId("second-window-status")).toHaveTextContent("Second worksheet reference: rows 31 – 50 · 20 of 80 rows read");
    expect(screen.getByTestId("first-window-status")).toHaveTextContent("whole sheet · 60 of 60 rows read");
    const recipe = spectralMock.mock.calls.at(-1)![1] as { fitRange?: unknown; secondarySource: { fitRange?: unknown } };
    expect(recipe.secondarySource.fitRange).toEqual({ rows: [30, 49] });
    expect(recipe.fitRange).toBeUndefined();
  });

  it("the first sheet's window (the Signal range section) reads the first sheet only; each status line names its own sheet's rows", async () => {
    await twoSheets();
    fireEvent.click(screen.getByTestId("signal-range"));
    fireEvent.click(screen.getByRole("button", { name: "Rows" }));
    type("Row from", "11");
    type("Row to", "20");
    type("Second worksheet first row", "31");
    type("Second worksheet last row", "50");
    await waitFor(() => expect(sentTo(0).time).toEqual(range(10, 19)));
    await waitFor(() => expect(sentTo(4).time).toEqual(range(30, 49)));
    expect(screen.getByTestId("first-window-status")).toHaveTextContent("First worksheet scan: rows 11 – 20 · 10 of 60 rows read");
    expect(screen.getByTestId("second-window-status")).toHaveTextContent("Second worksheet reference: rows 31 – 50 · 20 of 80 rows read");
    // Create hands the recipe with BOTH windows to the commit.
    createSignalMock.mockImplementation(async () => { // as the real command: the output is added, so active
      useApp.getState().addDataset({ id: "correlation-output", name: "correlation-output", data: SCAN.data });
      return "correlation-output";
    });
    fireEvent.click(screen.getByRole("button", { name: "Create worksheet" }));
    await waitFor(() => expect(useApp.getState()).toMatchObject({ activeId: "correlation-output", signalProcessingOpen: false }));
    const recipe = createSignalMock.mock.calls[0]![1] as { fitRange: unknown; inputRows: string; secondarySource: { fitRange: unknown } };
    expect(recipe.fitRange).toEqual({ rows: [10, 19] });
    expect(recipe.secondarySource.fitRange).toEqual({ rows: [30, 49] });
  });

  it("a window past the second sheet's end is refused by sheet name; nothing is sent for it and Create is disabled", async () => {
    await twoSheets();
    spectralMock.mockClear();
    type("Second worksheet first row", "70");
    type("Second worksheet last row", "95");
    await waitFor(() => expect(alerts()).toMatch(/Second worksheet "reference"/));
    expect(screen.getByRole("button", { name: "Create worksheet" })).toBeDisabled();
    expect(screen.getByTestId("second-window-status")).toHaveTextContent(/Second worksheet "reference"/);
    expect(spectralMock).not.toHaveBeenCalled();
  });

  it("a window past the FIRST sheet's end is refused by that sheet's name too", async () => {
    await twoSheets();
    fireEvent.click(screen.getByTestId("signal-range"));
    fireEvent.click(screen.getByRole("button", { name: "Rows" }));
    type("Row from", "50");
    type("Row to", "70");
    await waitFor(() => expect(alerts()).toMatch(/First worksheet "scan"/));
    expect(screen.getByRole("button", { name: "Create worksheet" })).toBeDisabled();
  });

  it("one box filled, or a backwards window, is refused with the reason", async () => {
    await twoSheets();
    type("Second worksheet first row", "5");
    await waitFor(() => expect(alerts()).toContain("Enter both the first and the last row of the second worksheet's window"));
    type("Second worksheet last row", "2");
    await waitFor(() => expect(alerts()).toContain("first row (5) must not be after its last row (2)"));
    expect(screen.getByRole("button", { name: "Create worksheet" })).toBeDisabled();
  });

  it("'Whole sheet' clears the second window; picking another second worksheet starts it on the whole sheet", async () => {
    await twoSheets();
    type("Second worksheet first row", "31");
    type("Second worksheet last row", "50");
    await waitFor(() => expect(sentTo(4).time).toHaveLength(20));
    fireEvent.click(screen.getByRole("button", { name: "Whole sheet" }));
    await waitFor(() => expect(sentTo(4).time).toHaveLength(80));
    type("Second worksheet first row", "31");
    type("Second worksheet last row", "50");
    const other = sheet("ref2", "reference 2", 90, 900);
    act(() => { useApp.setState({ datasets: [SCAN, REF, other] }); });
    fireEvent.change(screen.getByLabelText("Second worksheet"), { target: { value: other.id } });
    await waitFor(() => expect(sentTo(4).time).toHaveLength(90)); // rows of one sheet mean nothing on another
    expect(screen.getByLabelText("Second worksheet first row")).toHaveValue("");
  });
});
