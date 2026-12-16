// An imported Pareto page's text sizes (io/origin_project/opju_pareto_text.py, F-995) applied through `applyOriginFigure`:
// a size that differs from the Stage's own lands in the fields the Axis and Title popups edit, the export carries the same
// numbers (tick and axis-title sizes in `stat_axes`, the plot title's font in `text_fonts`), and a page that kept Origin's
// default sizes changes nothing. The numbers are the `pareto_text` specimens' page (6432 x 4560 at 600 per inch).

import { render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { beforeAll, beforeEach, describe, expect, it, vi } from "vitest";

import { exportStatplotFigure } from "../lib/api/figures";
import { statAxisView } from "../lib/statAxisView";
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

const LABELS = ["Shelf", "Additives", "Safety", "Package"];
const COUNTS = [33, 24, 12, 9];
const ds: Dataset = {
  id: "d3", name: "P:Book2B@3",
  data: {
    time: COUNTS.map((_, i) => i), values: COUNTS.map((c) => [c, 0]), labels: ["B", "C"], units: ["", ""],
    metadata: { origin_book: "Book2B@3", origin_column_names: ["B", "C"], origin_text_columns: { A: LABELS } },
  },
};
const curve: OriginCurve = { book: "Book2B@3", x: "A", y: "B", plotType: "pareto", xRecorded: true };
const page = { width: 6432, height: 4560, resx: 600, resy: 600 };
const entry = (id: string, pt?: Record<string, number>) => ({
  id, stem: "P", datasetId: "d3", siblingIds: ["d3"],
  figure: { name: "Graph1", x_from: 0, x_to: 1, x_log: false, y_from: 0, y_to: 40, y_log: false, n_curves: 1, annotations: [] as string[], curves: [curve], page, ...(pt ? { pareto_text_pt: pt } : {}) },
});

beforeEach(() => {
  vi.stubGlobal("ResizeObserver", MockResizeObserver);
  vi.mocked(exportStatplotFigure).mockResolvedValue(undefined);
  useApp.setState({
    datasets: [ds], activeId: null, history: [], future: [], macroSteps: [], statMode: false, statPicks: {},
    xKey: null, yKeys: null, hiddenChannels: [], errKeys: {}, plotWindows: [mainWindow(null, "w1")], focusedWindowId: "w1",
    titleFont: undefined, axisLabelStyles: {},
    originFigures: [
      entry("big", { tick: 22, axis_title: 30, plot_title: 40, tick_y2: 22, right_title: 30 }),
      entry("default", { tick: 14, tick_x: 14, tick_y2: 14, axis_title: 16, right_title: 16 }),
      entry("none"),
    ],
  });
});

describe("applyOriginFigure: a Pareto page's text sizes", () => {
  it("writes the sizes that differ into the popups' fields, and the Stage reads them back", () => {
    useApp.getState().applyOriginFigure("big");
    const s = useApp.getState();
    expect(s.statPicks.mode).toBe("pareto");
    // FIXED (F-1213): the Stage's 16 px ticks times each text's ratio to Origin's 22 pt ticks; the ticks themselves are never written
    expect(s.yFmt.size).toBeUndefined();
    expect(s.axisLabelStyles.y?.size).toBe(22); // 30 / 22 x 16
    expect(s.titleFont?.size).toBe(29); // 40 / 22 x 16
    const view = statAxisView(s, "pareto");
    expect(view).toMatchObject({ titlePx: 22 });
  });

  it("a page at Origin's default sizes (and a page with none) leaves the Stage's own", () => {
    for (const id of ["default", "none"]) {
      useApp.getState().applyOriginFigure(id);
      const s = useApp.getState();
      expect(s.yFmt.size).toBeUndefined();
      expect(s.axisLabelStyles.y?.size).toBeUndefined();
      expect(s.titleFont?.size).toBeUndefined();
    }
  });

  it("Export sends the same sizes", async () => {
    useApp.getState().applyOriginFigure("big");
    useApp.setState({ plotTitle: "Causes" });
    render(<StatStage />);
    await waitFor(() => expect(screen.getByRole("button", { name: /Export/ })).toBeEnabled());
    await userEvent.click(screen.getByRole("button", { name: /Export/ }));
    await confirmExportDialog();
    await waitFor(() => expect(vi.mocked(exportStatplotFigure).mock.calls.length).toBe(1));
    const spec = vi.mocked(exportStatplotFigure).mock.calls[0][0] as { stat_axes?: { tickPx: number; titlePx: number }; text_fonts?: { title?: { size?: number } } };
    expect(spec.stat_axes).toMatchObject({ titlePx: 22 });
    expect(spec.text_fonts?.title?.size).toBeCloseTo(29 * 0.75, 6); // points
  });

  it("a plot title larger than the strip takes its own line instead of the plot's", async () => {
    useApp.getState().applyOriginFigure("big");
    useApp.setState({ plotTitle: "Causes" });
    render(<StatStage />);
    const title = await screen.findByTestId("stat-plot-title");
    expect(parseFloat(title.style.height)).toBeGreaterThanOrEqual(29 * 1.25); // the 29 px font's line, not the old 28 px strip
  });
});
