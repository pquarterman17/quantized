// An imported older-ParetoBin page (io/origin_project/opju_paretobin.py, F-920) applied through `applyOriginFigure` and
// drawn by the real Statistics stage: the figure's flags become the Pareto's opt-in layout, the page's typed Y range
// (0 to 60) is the left axis, and Export sends the sheet-ordered bars with the line on the centres and the right
// axis to 110. The numbers are Graph2A's (read back from Origin: 33 24 12 9 6 5 3, then "Other" 8).

import { render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { beforeAll, beforeEach, describe, expect, it, vi } from "vitest";

import { exportStatplotFigure } from "../lib/api/figures";
import type { Dataset, OriginCurve } from "../lib/types";
import StatStage from "../components/Stage/StatStage";
import { loadOriginApplyLibs } from "./originApplyLibs";
import { useApp } from "./useApp";
import { mainWindow } from "./windowDefaults";
import { confirmExportDialog } from "../components/Stage/statExportDialogTestUtil";

vi.mock("../components/overlays/ConfirmDialog", () => ({ askConfirm: vi.fn() }));
vi.mock("../lib/api/figures", async (importOriginal) => ({
  ...(await importOriginal<typeof import("../lib/api/figures")>()),
  exportStatplotFigure: vi.fn(),
}));

class MockResizeObserver {
  observe(): void {}
  disconnect(): void {}
}

beforeAll(async () => {
  await loadOriginApplyLibs();
});

const LABELS = ["Shelf", "Additives", "Safety", "Package", "Bacteria", "Pesticide", "Raw", "Other"];
const COUNTS = [33, 24, 12, 9, 6, 5, 3, 8];
const ds: Dataset = {
  id: "d3", name: "P:Book2B@3",
  data: {
    time: COUNTS.map((_, i) => i),
    values: COUNTS.map((c) => [c, 0]),
    labels: ["B", "C"], units: ["", ""],
    metadata: { origin_book: "Book2B@3", origin_column_names: ["B", "C"], origin_text_columns: { A: LABELS } },
  },
};
const curve: OriginCurve = { book: "Book2B@3", x: "A", y: "B", plotType: "pareto", xRecorded: true };
const fig = (extra: Record<string, unknown>) => ({
  id: "p", stem: "P", datasetId: "d3", siblingIds: ["d3"],
  figure: { name: "Graph2A", x_from: 0.5, x_to: 8.5, x_log: false, y_from: 0, y_to: 60, y_log: false, n_curves: 1, annotations: [] as string[], curves: [curve], ...extra },
});

beforeEach(() => {
  vi.stubGlobal("ResizeObserver", MockResizeObserver);
  vi.mocked(exportStatplotFigure).mockResolvedValue(undefined);
  useApp.setState({
    datasets: [ds], activeId: null, history: [], future: [], macroSteps: [], statMode: false, statPicks: {},
    xKey: null, yKeys: null, hiddenChannels: [], errKeys: {}, plotWindows: [mainWindow(null, "w1")], focusedWindowId: "w1",
    originFigures: [
      fig({ pareto_centre_line: true, pareto_keep_order: true, pareto_right_max: 110 }),
      { ...fig({ pareto_centre_line: true }), id: "plain" },
      { ...fig({}), id: "raw" },
    ],
  });
});

describe("applyOriginFigure: an older ParetoBin page", () => {
  it("opens the Pareto with the layout, the typed left range, and Export sends them", async () => {
    useApp.getState().applyOriginFigure("p");
    const s = useApp.getState();
    expect(s.statMode).toBe(true);
    expect(s.statPicks).toMatchObject({ mode: "pareto", paretoSum: true });
    expect(s.statPicks.dist2Extra).toEqual({ paretoCentreLine: true, paretoKeepOrder: true, paretoRightMax: 110 });
    expect(s.yLim).toEqual([0, 60]); // the page's own Y range is the left axis (existing typed-range plumbing)
    render(<StatStage />);
    await waitFor(() => expect(screen.getByRole("checkbox", { name: "sheet order" })).toBeChecked());
    expect(screen.getByRole("checkbox", { name: "line on bars" })).toBeChecked();
    expect(screen.getByRole("textbox", { name: "right axis top" })).toHaveValue("110");
    expect(screen.queryByTestId("stat-stage-error")).toBeNull();
    await userEvent.click(screen.getByRole("button", { name: /Export/ }));
    await confirmExportDialog();
    await waitFor(() => expect(vi.mocked(exportStatplotFigure).mock.calls.length).toBe(1));
    const spec = vi.mocked(exportStatplotFigure).mock.calls[0][0];
    expect(spec.labels).toEqual(LABELS);
    expect(spec.data).toEqual(COUNTS); // the sheet's order, "Other" last
    expect(spec.dist3).toMatchObject({ type: "pareto", keep_order: true, centred: true, right_max: 110 });
    expect((spec as { stat_axes?: { y: { lim: unknown } } }).stat_axes?.y.lim).toEqual([0, 60]); // the left axis the screen drew
  });

  it("a page whose sort changes nothing carries no keep-order flag; a plain Pareto page carries none of the three", () => {
    useApp.getState().applyOriginFigure("plain");
    expect(useApp.getState().statPicks.dist2Extra).toEqual({ paretoCentreLine: true });
    useApp.getState().applyOriginFigure("raw");
    expect(useApp.getState().statPicks.dist2Extra).toBeUndefined();
  });
});
