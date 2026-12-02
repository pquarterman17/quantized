// F-180: a text category column that stops before the sheet's last row, through the real Statistics stage. Rows
// whose category is missing (a blank cell, or past the column's end) are left out of every group and counted in
// the status line, as non-finite values are.

import { render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { beforeEach, describe, expect, it, vi } from "vitest";

import { exportStatplotFigure } from "../../lib/api/figures";
import { statsBox } from "../../lib/api";
import type { Dataset } from "../../lib/types";
import { useApp } from "../../store/useApp";
import StatStage from "./StatStage";
import { confirmExportDialog } from "./statExportDialogTestUtil";

vi.mock("../../lib/api/figures", async (importOriginal) => ({
  ...(await importOriginal<typeof import("../../lib/api/figures")>()),
  exportStatplotFigure: vi.fn(),
}));
vi.mock("../../lib/api", async (importOriginal) => ({ ...(await importOriginal<typeof import("../../lib/api")>()), statsBox: vi.fn() }));

class MockResizeObserver {
  observe(): void {}
  disconnect(): void {}
}

// 7 rows; the category has 5 cells: rows 5 and 6 are past its end, row 2 is a blank cell.
const COST = [4, 1, 3, 2, 5, 6, 7];
const KIND = ["bolt", "nut", "", "bolt", "nut"];
const DS: Dataset = {
  id: "ts", name: "ts.csv",
  data: {
    time: COST.map((_, i) => i + 1), values: COST.map((v) => [v]),
    labels: ["cost"], units: [""], metadata: { origin_text_columns: { A: KIND } },
  },
};

const noCategoryRows = 3;

beforeEach(() => {
  vi.stubGlobal("ResizeObserver", MockResizeObserver);
  vi.mocked(exportStatplotFigure).mockResolvedValue(undefined);
  vi.mocked(statsBox).mockRejectedValue(new Error("offline"));
  useApp.setState({
    statMode: true,
    theme: "dark", accent: "violet", datasets: [DS], activeId: "ts", selection: null, yKeys: [0], xKey: null,
    seriesOrder: null, statStageSeed: null, statMarks: {}, statPicks: {}, history: [], future: [],
  });
});

describe("a short text category in the Statistics stage", () => {
  it("is a Pareto category: rows with none are left out, counted in the status line and in no bar", async () => {
    render(<StatStage />);
    await userEvent.click(screen.getByRole("radio", { name: "Pareto" }));
    const category = screen.getByRole("combobox", { name: "category" });
    expect([...category.querySelectorAll("option")].map((o) => o.textContent)).toContain("A");
    await userEvent.selectOptions(category, "A");
    await waitFor(() => expect(screen.getByText(`${noCategoryRows} rows with no category left out`)).toBeInTheDocument());
    expect(screen.queryByTestId("stat-stage-error")).toBeNull();
    await userEvent.click(screen.getByRole("button", { name: /Export/ }));
    await confirmExportDialog();
    await waitFor(() => expect(vi.mocked(exportStatplotFigure).mock.calls.length).toBe(1));
    expect(vi.mocked(exportStatplotFigure).mock.calls[0][0]).toMatchObject({ kind: "pareto", labels: ["bolt", "nut", "bolt", "nut"] });
  });

  it("is a group-by column of the box plot, and the left-out rows are counted too", async () => {
    render(<StatStage />);
    await userEvent.selectOptions(screen.getByRole("combobox", { name: "group by" }), "A");
    await userEvent.selectOptions(screen.getByRole("combobox", { name: "value" }), "cost");
    await waitFor(() => expect(screen.getByTestId("stat-group-notice")).toHaveTextContent(`${noCategoryRows} rows with no level`));
  });

  it("says nothing when the column fills every row", async () => {
    useApp.setState({ datasets: [{ ...DS, data: { ...DS.data, metadata: { origin_text_columns: { A: COST.map((_, i) => (i % 2 ? "b" : "a")) } } } }] });
    render(<StatStage />);
    await userEvent.click(screen.getByRole("radio", { name: "Pareto" }));
    await userEvent.selectOptions(screen.getByRole("combobox", { name: "category" }), "A");
    await waitFor(() => expect(screen.queryByTestId("stat-stage-error")).toBeNull());
    expect(screen.queryByText(/with no category left out/)).toBeNull();
  });
});
