// The Library's very first menu open on an X-window output (#1373's "Not done"): the replay rule loads lazily, and a menu opened
// BEFORE it resolved used to judge "Open in tool" by the old plan (enabled, then refused on click). Now the menu waits for the
// rule, and a menu built without it shows the item disabled as "checking", never the old plan. The rule's import is held shut
// here, in a second module graph that never loads the result panel (which imports the rule statically).

import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";

import type { AnalysisResult } from "../../lib/analysisResult";
import type { Dataset } from "../../lib/types";
import { useAnalysisExtras } from "../../store/analysisExtras";
import { useAnalysisSelection } from "../../store/analysisSelection";
import { useApp } from "../../store/useApp";
import TimeSeriesPanel from "../workshops/timeseries/TimeSeriesPanel";

const api = vi.hoisted(() => ({ tsCorrelogram: vi.fn() }));
vi.mock("../../lib/api/timeseries", async (importOriginal) => ({ ...(await importOriginal<typeof import("../../lib/api/timeseries")>()), ...api }));
vi.mock("../workshops/SmallUPlot", () => ({ default: ({ label }: { label: string }) => <div data-testid="plot">{label}</div> }));
class MockResizeObserver {
  observe(): void {}
  disconnect(): void {}
}

const N = 40;
const LO = 10;
const SHEET: Dataset = {
  id: "d1", name: "log.csv", workbookId: "w1",
  data: { time: Array.from({ length: N }, (_, i) => i), values: Array.from({ length: N }, (_, i) => [Math.sin(i / 3), i]), labels: ["val", "g"], units: ["", ""], metadata: { x_column_name: "t" } },
};
const correlogram = (n: number) => ({
  dt: 1, irregular: false, n, alpha: 0.05, lags: [0, 1, 2, 3, 4, 5], acf: [1, 0.5, 0.2, 0.1, 0, 0], pacf: [1, 0.5, 0, 0, 0, 0], white_noise_band: 0.3,
  acf_bartlett_band: [null, 0.3, 0.3, 0.3, 0.3, 0.3], pacf_band: 0.3, ljung_box: [{ lag: 5, q: 12.5, df: 5, p: 0.03 }],
});
const editRow = (row: number) => useApp.setState((s) => ({ datasets: s.datasets.map((d) => (d.id === "d1" ? { ...d, data: { ...d.data, values: d.data.values.map((r, i) => (i === row ? [9, r[1]!] : r)) } } : d)) }));

beforeEach(() => {
  vi.clearAllMocks();
  vi.stubGlobal("ResizeObserver", MockResizeObserver);
  useAnalysisSelection.setState({ toolId: null, selection: null, parked: {}, offeredRanges: {} });
  useAnalysisExtras.setState({ open: [] });
  useApp.setState({
    datasets: [SHEET], activeId: "d1", selection: null, status: "", reports: [], analysisResults: [], history: [], future: [], staleDatasets: [], staleFits: [],
    xKey: null, exchangeXY: false, recalcMode: "manual", openAnalysisResultId: null, workbooks: [{ id: "w1", name: "W" }], folders: [],
  });
  api.tsCorrelogram.mockImplementation(async (body: { y: number[] }) => correlogram(body.y.length));
});

async function saved(): Promise<AnalysisResult> {
  const view = render(<TimeSeriesPanel />);
  const header = await screen.findByTestId("time-series-range");
  if (header.getAttribute("aria-expanded") !== "true") fireEvent.click(header);
  fireEvent.change(screen.getByLabelText("X from"), { target: { value: String(LO) } });
  fireEvent.change(screen.getByLabelText("X to"), { target: { value: String(N - 1) } });
  await waitFor(() => expect(screen.getByRole("button", { name: "Run" })).toBeEnabled());
  fireEvent.click(screen.getByRole("button", { name: "Run" }));
  await screen.findByText("lag 5");
  const add = await screen.findByRole("button", { name: "Add as worksheet" });
  await waitFor(() => expect(add).toBeEnabled());
  fireEvent.click(add);
  await waitFor(() => expect(useApp.getState().analysisResults).toHaveLength(1));
  view.unmount();
  return useApp.getState().analysisResults[0]!;
}


const itemOf = (items: { label?: string; disabled?: boolean; title?: string }[]) => items.find((i) => i.label === "Open in Time series")!;

describe("the Library menu's first open on an X-window output", () => {
  it("waits for the replay rule, and never offers the old plan while it has not loaded", async () => {
    // Phase 1: a real saved X-window output, with a change INSIDE its window (the old plan would still enable the item).
    const saved1 = await saved();
    editRow(20);
    const datasets = useApp.getState().datasets;
    const result: AnalysisResult = { ...saved1, stale: true };
    // Phase 2: a fresh module graph with the rule's import held shut.
    vi.resetModules();
    let release!: () => void;
    const gate = new Promise<void>((resolve) => { release = resolve; });
    vi.doMock("../../lib/reopenAvailability", async () => { await gate; return vi.importActual("../../lib/reopenAvailability"); });
    const rtl = await import("@testing-library/react");
    const { useApp: app } = await import("../../store/useApp");
    const { buildLibraryHierarchy } = await import("../../lib/libraryHierarchy");
    const { buildArtifactMenu } = await import("./artifactContextActions");
    const { useArtifactMenuState } = await import("./useArtifactMenuState");
    app.setState({ datasets, workbooks: [{ id: "w1", name: "W" }], folders: [], analysisResults: [result] } as never);
    const node = buildLibraryHierarchy({
      folders: [], workbooks: [{ id: "w1", name: "W" }], datasets, editableFigures: [], publicationFigures: [], pages: [], reports: [], analysisResults: [result],
    }).byKey.get(`analysis-result:${result.id}`) as Parameters<typeof buildArtifactMenu>[0];

    // a menu built before the rule resolved: disabled "checking", not the old (enabled) plan
    const early = itemOf(buildArtifactMenu(node) as never);
    expect(early.disabled).toBe(true);
    expect(early.title).toMatch(/Checking/);

    // the real open path: the menu stays shut until the rule has loaded, then judges by it
    const hook = rtl.renderHook(() => useArtifactMenuState());
    rtl.act(() => hook.result.current[1]({ x: 1, y: 2, node }));
    await Promise.resolve();
    expect(hook.result.current[0]).toBeNull();
    release();
    await rtl.waitFor(() => expect(hook.result.current[0]).not.toBeNull());
    const first = itemOf(buildArtifactMenu(hook.result.current[0]!.node) as never);
    expect(first.disabled).toBe(true);
    expect(first.title).toContain("are not the ones this result read"); // the panel's reason, as every later open
    vi.doUnmock("../../lib/reopenAvailability");
  });
});
