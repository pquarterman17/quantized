// An imported Origin Pareto page (io/origin_project/opju_pareto.py, F-181) applied through `applyOriginFigure`,
// then drawn by the real Statistics stage: the text category A (5 cells on a 6-row sheet, F-180) and the counts B
// give the specimen's bars, and Export sends them. Numbers are the `pareto` specimen's.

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

const NAN = Number.NaN;
const COUNTS = [42, 27, 15, 9, 4];
const CUM = [0, 43.29896907216495, 71.1340206185567, 86.5979381443299, 95.87628865979381, 100];
const ds: Dataset = {
  id: "d2", name: "P:Specimen@2",
  data: {
    time: [0.5, 1.5, 2.5, 3.5, 4.5, 5.5],
    values: [...COUNTS, NAN].map((b, i) => [b, CUM[i]]),
    labels: ["Count", "Cumulative Frequency"], units: ["", ""],
    metadata: {
      origin_book: "Specimen@2", x_column_name: "C", origin_column_names: ["B", "D"],
      origin_text_columns: { A: ["alpha", "beta", "gamma", "delta", "eps"] },
    },
  },
};
const curve: OriginCurve = { book: "Specimen@2", x: "A", y: "B", plotType: "pareto", xRecorded: true };
const entry = (id: string, curves: OriginCurve[], extra: Record<string, unknown> = {}) => ({
  id, stem: "P", datasetId: "d2", siblingIds: ["d2"],
  figure: { name: id, x_from: 0.5, x_to: 5.5, x_log: false, y_from: 0, y_to: 97, y_log: false, n_curves: curves.length, annotations: [] as string[], curves, ...extra },
});

beforeEach(() => {
  vi.stubGlobal("ResizeObserver", MockResizeObserver);
  vi.mocked(exportStatplotFigure).mockResolvedValue(undefined);
  useApp.setState({
    datasets: [ds], activeId: null, history: [], future: [], macroSteps: [], statMode: false, statPicks: {},
    xKey: null, yKeys: null, hiddenChannels: [], errKeys: {}, plotWindows: [mainWindow(null, "w1")], focusedWindowId: "w1",
    originFigures: [entry("par", [curve]), entry("parTable", [curve], { pareto_table: true }), entry("noText", [{ ...curve, x: "Z" }]),
      entry("titled", [curve], { plot_title: "A", pareto_right_title: "Cumulative Frequency" })],
  });
});

describe("applyOriginFigure: a Pareto page", () => {
  it("opens the Pareto mode summing the counts per text category, and Export sends the specimen's bars", async () => {
    useApp.getState().applyOriginFigure("par");
    const s = useApp.getState();
    expect(s.statMode).toBe(true);
    expect(s.statPicks).toMatchObject({ mode: "pareto", paretoSum: true, paretoTable: false });
    expect(s.statPicks.cols?.value).toEqual([0, "Count"]);
    expect(s.statPicks.cols?.group?.[1]).toBe("A");
    render(<StatStage />);
    await waitFor(() => expect(screen.getByRole("combobox", { name: "category" })).toHaveValue(String(s.statPicks.cols?.group?.[0])));
    expect(screen.queryByTestId("stat-stage-error")).toBeNull();
    expect(screen.queryByText(/left out/)).toBeNull(); // the sheet's 6th row has no category AND no count: nothing is lost
    await userEvent.click(screen.getByRole("button", { name: /Export/ }));
    await confirmExportDialog();
    await waitFor(() => expect(vi.mocked(exportStatplotFigure).mock.calls.length).toBe(1));
    const spec = vi.mocked(exportStatplotFigure).mock.calls[0][0];
    expect(spec).toMatchObject({ kind: "pareto", labels: ["alpha", "beta", "gamma", "delta", "eps"] });
    expect(spec.data).toEqual(COUNTS);
    expect(spec.dist3).toMatchObject({ type: "pareto", count: false, table: false });
  });

  it("switches the table on only when the importer proved Origin's table", () => {
    useApp.getState().applyOriginFigure("parTable");
    expect(useApp.getState().statPicks).toMatchObject({ mode: "pareto", paretoTable: true });
  });

  it("is not opened when the named category is not a text column of the sheet", () => {
    useApp.getState().applyOriginFigure("noText");
    expect(useApp.getState().statPicks.mode).not.toBe("pareto");
  });

  it("carries the proven plot title and right axis title, and the reference stays off (F-195 to F-197)", async () => {
    useApp.getState().applyOriginFigure("titled");
    const s = useApp.getState();
    expect(s.plotTitle).toBe("A");
    expect(s.statPicks.dist2Extra).toEqual({ paretoRightTitle: "Cumulative Frequency" }); // no paretoCutoff: the file stores no level
    render(<StatStage />);
    await waitFor(() => expect(screen.getByRole("textbox", { name: "right axis title" })).toHaveValue("Cumulative Frequency"));
    expect(screen.getByRole("checkbox", { name: "reference" })).not.toBeChecked();
    await userEvent.click(screen.getByRole("button", { name: /Export/ }));
    await confirmExportDialog();
    await waitFor(() => expect(vi.mocked(exportStatplotFigure).mock.calls.length).toBe(1));
    const spec = vi.mocked(exportStatplotFigure).mock.calls[0][0];
    expect(spec.title).toBe("A");
    expect(spec.dist3).toMatchObject({ right_label: "Cumulative Frequency" });
    expect(spec.dist3).not.toHaveProperty("cutoff");
  });
});
