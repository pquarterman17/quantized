// An imported Origin Pareto or marginal page's decoded axis titles reach the Statistics stage and its export request (#1417):
// the Pareto's proven-hidden X title draws none (the stage used to name the category column under the axis) and its "Count" Y title
// is the left axis' title; a marginal page's own X / Y titles name its axes. A page that decodes nothing keeps the stage's labels.
// Q-Q decodes no axis title and a CDF page opens on the XY stage, so those two have nothing to wire (see `lib/originStatTitles`).

import { render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { beforeAll, beforeEach, describe, expect, it, vi } from "vitest";

import { exportStatplotFigure } from "../lib/api/figures";
import { BLANK_TITLE } from "../lib/sharedAxisTitle";
import { withStatTitles } from "../lib/originStatTitles";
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

const NAN = Number.NaN;
const ds: Dataset = {
  id: "d2", name: "P:Specimen@2",
  data: {
    time: [0.5, 1.5, 2.5, 3.5, 4.5, 5.5],
    values: [42, 27, 15, 9, 4, NAN].map((b) => [b, 0]),
    labels: ["Count", "Cumulative Frequency"], units: ["", ""],
    metadata: { origin_book: "Specimen@2", x_column_name: "C", origin_column_names: ["B", "D"], origin_text_columns: { A: ["alpha", "beta", "gamma", "delta", "eps"] } },
  },
};
const curve: OriginCurve = { book: "Specimen@2", x: "A", y: "B", plotType: "pareto", xRecorded: true };
const entry = (id: string, extra: Record<string, unknown>) => ({
  id, stem: "P", datasetId: "d2", siblingIds: ["d2"],
  figure: { name: id, x_from: 0.5, x_to: 5.5, x_log: false, y_from: 0, y_to: 97, y_log: false, n_curves: 1, annotations: [] as string[], curves: [curve], ...extra },
});

beforeEach(() => {
  vi.stubGlobal("ResizeObserver", MockResizeObserver);
  vi.mocked(exportStatplotFigure).mockResolvedValue(undefined);
  useApp.setState({
    datasets: [ds], activeId: null, history: [], future: [], macroSteps: [], statMode: false, statPicks: {},
    xKey: null, yKeys: null, hiddenChannels: [], errKeys: {}, plotWindows: [mainWindow(null, "w1")], focusedWindowId: "w1",
    originFigures: [entry("hidden", { x_title: "", y_title: "Count", x_title_hidden: true }), entry("plain", {})],
  });
});

describe("the decoded axis titles of a Pareto page", () => {
  it("seeds the picks: a hidden X title is blank, the Y title is Origin's", () => {
    useApp.getState().applyOriginFigure("hidden");
    expect(useApp.getState().statPicks.dist2Extra).toMatchObject({ xTitle: BLANK_TITLE, yTitle: "Count" });
  });

  it("draws and exports them: no category name under the axis, the left axis titled Count", async () => {
    useApp.getState().applyOriginFigure("hidden");
    render(<StatStage />);
    await waitFor(() => expect(screen.getByRole("combobox", { name: "category" })).toHaveValue(String(useApp.getState().statPicks.cols?.group?.[0])));
    await userEvent.click(screen.getByRole("button", { name: /Export/ }));
    await confirmExportDialog();
    await waitFor(() => expect(vi.mocked(exportStatplotFigure).mock.calls.length).toBe(1));
    expect(vi.mocked(exportStatplotFigure).mock.calls[0][0]).toMatchObject({ kind: "pareto", x_label: BLANK_TITLE, y_label: "Count" });
  });

  it("keeps the stage's own labels when the page decodes no title", async () => {
    useApp.getState().applyOriginFigure("plain");
    expect(useApp.getState().statPicks.dist2Extra?.xTitle).toBeUndefined();
    render(<StatStage />);
    await waitFor(() => expect(screen.getByRole("combobox", { name: "category" })).toHaveValue(String(useApp.getState().statPicks.cols?.group?.[0])));
    await userEvent.click(screen.getByRole("button", { name: /Export/ }));
    await confirmExportDialog();
    await waitFor(() => expect(vi.mocked(exportStatplotFigure).mock.calls.length).toBe(1));
    expect(vi.mocked(exportStatplotFigure).mock.calls[0][0]).toMatchObject({ x_label: "A", y_label: "Count" });
  });
});

describe("withStatTitles", () => {
  const seed = { statMode: true as const, statPicks: { mode: "marginal" as const, dist2Extra: { binX: { width: 1, start: 0 } } } };
  it("adds a marginal page's X and Y titles beside its other picks", () => {
    expect(withStatTitles(seed, { x_title: "A", y_title: "B" }).statPicks?.dist2Extra).toMatchObject({ xTitle: "A", yTitle: "B", binX: { width: 1 } });
  });
  it("leaves a page with no decoded title, and a page that did not open, as it was", () => {
    expect(withStatTitles(seed, { x_title: "", y_title: "" })).toBe(seed);
    expect(withStatTitles({}, { x_title: "A" })).toEqual({});
  });
});
