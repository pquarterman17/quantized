// The default layout's Analysis window uses the Analysis Center's search: a combobox over tools AND saved
// results (analysis results, curve fits and fit report sheets), opened the way the Library opens them.

import { fireEvent, render, screen, within } from "@testing-library/react";
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";

import type { AnalysisResult } from "../../../lib/analysisResult";
import { dock, emptyLayout } from "../../../lib/windowLayout/ops";
import { defaultPlotView, type PlotWindow } from "../../../lib/plotview";
import type { Dataset } from "../../../lib/types";
import { resetAnalysisCenterPreferencesForTests } from "../../../store/analysisCenter";
import { resetOriginReviewForTests } from "../../../store/originReviewWindow";
import { useApp } from "../../../store/useApp";
import { resetInspectedForTests } from "./inspectedDatasets";
import LayoutHost from "./LayoutHost";

vi.mock("../../Stage/PlotStage", () => ({ default: () => <div data-testid="plot-stage" /> }));
vi.mock("../../windows/BackgroundPlotWindow", () => ({ default: ({ windowId }: { windowId: string }) => <div data-testid={`bg-${windowId}`} /> }));
vi.mock("../../Inspector/Inspector", () => ({ default: () => <aside className="qzk-inspector" data-testid="inspector" /> }));
vi.mock("../../Stage/worksheet/WorksheetPane", () => ({ default: ({ datasetId }: { datasetId: string }) => <div data-testid={`grid-${datasetId}`} /> }));
vi.mock("../../windows/useWindowCommands", () => ({ useWindowCommands: () => {} }));
vi.mock("../../history/useHistoryCommands", () => ({ useHistoryCommands: () => {} }));
vi.mock("../../../commands/recentProjectsCommands", () => ({ useRecentProjectsCommands: () => {} }));
vi.mock("../../../commands/relinkCommands", () => ({ useRelinkCommands: () => {} }));
vi.mock("../../../commands/workbookTransferCommands", () => ({ useWorkbookTransferCommands: () => {} }));
vi.mock("../../../commands/projectLockCommands", () => ({ useProjectLockCommands: () => {} }));

class MockResizeObserver {
  observe(): void {}
  disconnect(): void {}
}
beforeAll(() => vi.stubGlobal("ResizeObserver", MockResizeObserver));
afterAll(() => vi.unstubAllGlobals());

const sheet = (id: string, name: string, extra: Partial<Dataset> = {}, metadata: Record<string, unknown> = { technique: "xrd.powder" }): Dataset => ({
  id, name,
  data: { time: Array.from({ length: 12 }, (_, i) => i), values: Array.from({ length: 12 }, (_, i) => [i, i * 2]), labels: ["A", "B"], units: ["", ""], metadata },
  ...extra,
});
const FIT = { model: "Linear", xKey: null, yKey: 0, params: [1, 2], fittedAt: "2026-12-01T00:00:00Z" } as Dataset["fitSpec"];
const D1 = sheet("d1", "Pattern one");
const FITTED = sheet("d3", "Fitted sheet", { fitSpec: FIT });
const REPORT = sheet("d4", "Pattern one \u2014 Linear fit report", {}, { sheet_kind: "fit-report" });
const win = (id: string, datasetId: string): PlotWindow => ({
  id, kind: "plot", title: `Graph ${id}`, datasetId, geometry: { x: 40, y: 40, w: 480, h: 360 }, z: 1, winState: "normal",
  view: defaultPlotView(), bg: "theme", linkGroup: null, pinned: false,
});
const saved = (id: string, name: string): AnalysisResult => ({
  version: 1, id, name, producer: { id: "p", label: "Find peaks", version: 1 },
  sources: [{ datasetId: "d1", role: "input" }], outputs: [], warnings: [], createdAt: "2026-10-10T12:00:00Z",
});

function seed(results: AnalysisResult[], datasets: Dataset[]) {
  localStorage.clear();
  resetAnalysisCenterPreferencesForTests();
  resetInspectedForTests();
  const l = dock(dock(emptyLayout(), "plot:w1", "centre"), "analysis", "right");
  useApp.setState({
    datasets, activeId: "d1", selectedIds: ["d1"], plotWindows: [win("w1", "d1")], focusedWindowId: "w1", layoutMode: "windows",
    windowLayout: l, leftCollapsed: false, analysisResults: results, editableFigures: [], reports: [], staleDatasets: [], staleFits: [],
    openAnalysisResultId: null, curveFitOpen: false, stageTab: "plot",
  });
}
async function field() {
  render(<LayoutHost />);
  return screen.findByRole("combobox", { name: "Search tools and results" });
}
const savedGroup = () => within(screen.getByRole("group", { name: "Saved results" }));

beforeEach(() => resetOriginReviewForTests());

describe("the Analysis window search is the Analysis Center's", () => {
  it("is a combobox; tools and saved results are separate groups; ArrowDown then Enter opens a saved result", async () => {
    seed([saved("r1", "Peak area summary")], [D1]);
    const box = await field();
    fireEvent.change(box, { target: { value: "peak" } });
    expect(within(screen.getByRole("group", { name: "Tools" })).getAllByRole("option").length).toBeGreaterThan(0);
    expect(savedGroup().getByRole("option", { name: /Peak area summary/ })).toHaveTextContent("Saved result \u00b7 Find peaks \u00b7 Pattern one");
    expect(screen.getAllByRole("status").some((e) => /^\d+ tools?, 1 saved result\.$/.test(e.textContent ?? ""))).toBe(true);
    const tools = within(screen.getByRole("group", { name: "Tools" })).getAllByRole("option").length;
    for (let i = 0; i < tools; i++) fireEvent.keyDown(box, { key: "ArrowDown" });
    fireEvent.keyDown(box, { key: "Enter" });
    expect(useApp.getState().openAnalysisResultId).toBe("r1");
  });

  it("Clear search restores the tool list", async () => {
    seed([], [D1]);
    const box = await field();
    fireEvent.change(box, { target: { value: "peak" } });
    expect(screen.queryByRole("heading", { name: "Tools" })).not.toBeNull();
    fireEvent.keyDown(box, { key: "Escape" });
    expect(box).toHaveValue("");
    expect(screen.queryByRole("listbox")).toBeNull();
  });

  it("finds a curve fit that lives on a worksheet by its name and opens that worksheet", async () => {
    seed([], [D1, FITTED]);
    const box = await field();
    fireEvent.change(box, { target: { value: "Linear fit" } });
    const option = savedGroup().getByRole("option", { name: /Linear fit \u00b7 Fitted sheet/ });
    expect(option).toHaveTextContent("Saved result \u00b7 Curve fit \u00b7 Fitted sheet");
    fireEvent.click(option);
    expect(useApp.getState().activeId).toBe("d3");
  });

  it("finds a fit report sheet by name and opens it as a worksheet", async () => {
    seed([], [D1, REPORT]);
    const box = await field();
    fireEvent.change(box, { target: { value: "linear fit report" } });
    const option = savedGroup().getByRole("option", { name: /Linear fit report/ });
    expect(option).toHaveTextContent("Fit report sheet");
    fireEvent.click(option);
    // What the Library's open does for a report sheet: it is selected and shown in a worksheet window, never plotted.
    await expect.poll(() => useApp.getState().plotWindows.some((w) => w.datasetId === "d4")).toBe(true);
    expect(useApp.getState().selectedIds).toContain("d4");
  });

  it("lists a fit once when its catalog result exists, and finds a report sheet through its result", async () => {
    const report: AnalysisResult = { ...saved("rr", "Pattern one \u2014 Linear fit"), producer: { id: "curvefit-report", label: "Fit report sheet", version: 1 }, outputs: [{ datasetId: "d4", role: "linked-worksheet" }] };
    seed([{ ...saved("rf", "Linear fit \u00b7 Fitted sheet"), settingsRef: { datasetId: "d3", field: "fitSpec" } }, report], [D1, FITTED, REPORT]);
    const box = await field();
    fireEvent.change(box, { target: { value: "linear fit" } });
    expect(savedGroup().getAllByRole("option")).toHaveLength(2);
    fireEvent.change(box, { target: { value: "linear fit report" } });
    const option = savedGroup().getByRole("option", { name: /Linear fit/ });
    fireEvent.click(option);
    expect(useApp.getState().openAnalysisResultId).toBe("rr");
  });
});
