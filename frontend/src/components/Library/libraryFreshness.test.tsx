// The Library row's "Out of date" badge and the Library menu's "Open in tool" judge an X-window output by the SAME rule as the
// result panel (lib/committedOutputCurrent.ts, lib/reopenAvailability.ts), so the Library and the panel never disagree: a change
// OUTSIDE the window reads Current and Open in tool is enabled, one INSIDE reads Out of date and Open in tool is disabled with the
// reason. An output without `parameters.xRangeRows` (saved before it was recorded) keeps the old flag-only behaviour.

import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";

import type { AnalysisResult } from "../../lib/analysisResult";
import { buildLibraryHierarchy } from "../../lib/libraryHierarchy";
import { X_RANGE_ROWS_PARAM } from "../../lib/recordedXWindowRows";
import type { Dataset } from "../../lib/types";
import { useAnalysisExtras } from "../../store/analysisExtras";
import { useAnalysisSelection } from "../../store/analysisSelection";
import { useApp } from "../../store/useApp";
import type { ContextMenuItem } from "../overlays/ContextMenu";
import TimeSeriesPanel from "../workshops/timeseries/TimeSeriesPanel";
import ArtifactRow from "./ArtifactRows";
import { buildArtifactMenu, type ArtifactNode } from "./artifactContextActions";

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
const resetSource = () => useApp.setState((s) => ({ datasets: s.datasets.map((d) => (d.id === "d1" ? SHEET : d)) }));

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

/** The Library's tree row and context menu for `result`, built from the live store like the app does. */
function library(result: AnalysisResult) {
  const { datasets } = useApp.getState();
  const node = buildLibraryHierarchy({
    folders: [], workbooks: [{ id: "w1", name: "W" }], datasets, editableFigures: [], publicationFigures: [], pages: [], reports: [], analysisResults: [result],
  }).byKey.get(`analysis-result:${result.id}`) as Extract<ArtifactNode, { kind: "analysis-result" }>;
  const menuItem = () => buildArtifactMenu(node).find((i): i is Extract<ContextMenuItem, { label: string }> => "label" in i && i.label === "Open in Time series")!;
  return { row: <ArtifactRow node={node} depth={0} />, menuItem };
}
/** A saved file or the recalc engine flags the output stale after ANY source change; the rule decides what that means. */
const flagged = (result: AnalysisResult, record = true): AnalysisResult => {
  const parameters = { ...result.parameters };
  if (!record) delete parameters[X_RANGE_ROWS_PARAM];
  return { ...result, parameters, stale: true };
};
const label = "Time series";

describe("Library row and menu follow the result panel's rule for an X-window output", () => {
  it("a change OUTSIDE the window reads Current, and Open in tool is enabled", async () => {
    const result = flagged(await saved());
    for (const outside of [() => editRow(2), () => useApp.getState().toggleRowExcluded("d1", 2), () => useApp.getState().setDatasetFilter("d1", [{ col: 1, kind: "range", min: 5 }])]) {
      resetSource();
      outside();
      const { row, menuItem } = library(result);
      const view = render(row);
      await waitFor(() => expect(screen.getByText(label)).toBeInTheDocument());
      await waitFor(() => expect(menuItem().disabled).not.toBe(true));
      expect(screen.queryByText(/Out of date/)).toBeNull();
      view.unmount();
    }
  });

  it("a change INSIDE the window reads Out of date, and Open in tool is disabled with the reason", async () => {
    const result = flagged(await saved());
    for (const inside of [() => editRow(20), () => useApp.getState().toggleRowExcluded("d1", 15), () => useApp.getState().setDatasetFilter("d1", [{ col: 1, kind: "range", min: 12 }])]) {
      resetSource();
      inside();
      const { row, menuItem } = library(result);
      const view = render(row);
      expect(await screen.findByText(`${label} · Out of date`)).toBeInTheDocument();
      await waitFor(() => expect(menuItem().disabled).toBe(true));
      expect(menuItem().title).toContain("are not the ones this result read");
      view.unmount();
    }
  });

  it("an unchanged source with a stale flag reads Current (the panel's Current), and a clean result stays plain", async () => {
    const result = await saved();
    const { row, menuItem } = library(flagged(result));
    render(row);
    await waitFor(() => expect(screen.getByText(label)).toBeInTheDocument());
    await waitFor(() => expect(menuItem().disabled).not.toBe(true));
    expect(screen.queryByText(/Out of date/)).toBeNull();
  });

  it("an output without the record keeps the old behaviour: the flag decides, and the menu does not judge the window", async () => {
    const result = flagged(await saved(), false);
    editRow(2); // outside the window
    const { row, menuItem } = library(result);
    render(row);
    expect(await screen.findByText(`${label} · Out of date`)).toBeInTheDocument();
    expect(menuItem().disabled).not.toBe(true);
    resetSource();
    editRow(20); // inside: the old menu still offers it (the click's own refusal is the backstop)
    expect(library(result).menuItem().disabled).not.toBe(true);
  });
});
