// Show formulas given the moment the sheet appears (CI 2026-12-23: the command was refused as "isn't ready yet").
// Alone in its file: the gap exists only while the sheet's code loads for the first time.

import { render, waitFor } from "@testing-library/react";
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";

import { buildEditDataExtras } from "../../../commands/editDataExtras";
import { loadFormulaExtension } from "../../../lib/formulaExt";
import { defaultPlotView, type PlotWindow } from "../../../lib/plotview";
import type { Dataset } from "../../../lib/types";
import { dock, emptyLayout } from "../../../lib/windowLayout/ops";
import { useApp } from "../../../store/useApp";
import { pickLayout } from "../../ActionBar/barTestkit";
import LayoutHost from "./LayoutHost";

vi.mock("../../Stage/PlotStage", () => ({ default: () => <div data-testid="plot-stage" /> }));
vi.mock("../../windows/BackgroundPlotWindow", () => ({ default: ({ windowId }: { windowId: string }) => <div data-testid={`bg-${windowId}`} /> }));
vi.mock("../../Inspector/Inspector", () => ({ default: () => <aside className="qzk-inspector" data-testid="inspector" /> }));
vi.mock("../../windows/useWindowCommands", () => ({ useWindowCommands: () => {} }));
vi.mock("../../history/useHistoryCommands", () => ({ useHistoryCommands: () => {} }));
vi.mock("../../../commands/recentProjectsCommands", () => ({ useRecentProjectsCommands: () => {} }));
vi.mock("../../../commands/relinkCommands", () => ({ useRelinkCommands: () => {} }));
vi.mock("../../../commands/workbookTransferCommands", () => ({ useWorkbookTransferCommands: () => {} }));
vi.mock("../../../commands/projectLockCommands", () => ({ useProjectLockCommands: () => {} }));

class MockResizeObserver {
  observe(): void {}
  unobserve(): void {}
  disconnect(): void {}
}
beforeAll(() => {
  vi.stubGlobal("ResizeObserver", MockResizeObserver);
  vi.stubGlobal("fetch", () => Promise.reject(new Error("offline")));
});
afterAll(() => vi.unstubAllGlobals());

const mk = (id: string, name: string): Dataset => ({
  id, name,
  data: { time: [0, 1, 2], values: [[3, 30], [1, 10], [2, 20]], labels: ["Temp", "Field"], units: ["K", "Oe"], metadata: {} },
});
const win: PlotWindow = {
  id: "w1", kind: "plot", title: "Plot", datasetId: "run", geometry: { x: 40, y: 40, w: 480, h: 360 }, z: 1, winState: "normal",
  view: defaultPlotView(), bg: "theme", linkGroup: null, pinned: false,
};
const s = () => useApp.getState();
const cell = (pos: number, col: number): HTMLElement | null => document.querySelector<HTMLElement>(`[role=gridcell][id$="-r${pos}-c${col + 1}"]`);
const run = () => buildEditDataExtras(() => useApp.getState()).find((a) => a.id === "show-formulas")!.run();

beforeEach(async () => {
  localStorage.clear();
  await loadFormulaExtension();
  (window as { innerWidth: number }).innerWidth = 1440;
  useApp.setState({
    datasets: [mk("run", "Run 1"), mk("other", "Other")],
    activeId: "run", selectedIds: ["run"], worksheetId: null, recalcMode: "auto", staleDatasets: [], history: [], future: [], namedRanges: [],
    plotWindows: [win], focusedWindowId: "w1", layoutMode: "windows", stageTab: "plot", status: "", worksheetSelections: {}, selection: null,
    windowLayout: dock(dock(emptyLayout(), "plot:w1", "centre"), "style", "right"), leftCollapsed: false, layoutTileBelow: 0,
  } as Partial<ReturnType<typeof useApp.getState>>);
  s().addFormula("run", "Sum", "Temp + Field");
  s().addFormula("other", "Sum", "Temp * Field");
});
afterEach(() => void ((window as { innerWidth: number }).innerWidth = 1024));

describe("Show formulas on a sheet that has just appeared", () => {
  it("acts on the sheet from the moment its cells are drawn", async () => {
    render(<LayoutHost />);
    let ran = false;
    // A mutation callback runs right after the commit, before any passive effect.
    const drawn = new MutationObserver(() => {
      if (ran || cell(0, 2)?.textContent !== "33.0000") return;
      ran = true;
      run();
    });
    drawn.observe(document.body, { childList: true, subtree: true, characterData: true });
    pickLayout("Graph and worksheet side by side");
    await waitFor(() => expect(ran).toBe(true));
    drawn.disconnect();
    expect(s().status).not.toMatch(/isn't ready yet/);
    await waitFor(() => expect(cell(0, 2)?.textContent).toBe("A + B"));
  });
});
