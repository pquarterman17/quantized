// The Pareto mode through the real Statistics stage: the mode button, the category / bars / value /
// table controls, and Export, driven the way a user does (the request itself is pinned by
// statParetoParity.test.ts).

import { render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { beforeEach, describe, expect, it, vi } from "vitest";

import { exportStatplotFigure } from "../../lib/api/figures";
import type { Dataset } from "../../lib/types";
import { useApp } from "../../store/useApp";
import StatStage from "./StatStage";

vi.mock("../../lib/api/figures", async (importOriginal) => ({
  ...(await importOriginal<typeof import("../../lib/api/figures")>()),
  exportStatplotFigure: vi.fn(),
}));

class MockResizeObserver {
  observe(): void {}
  disconnect(): void {}
}

const DS: Dataset = {
  id: "pp", name: "pp.csv",
  data: {
    time: [1, 2, 3, 4, 5, 6],
    values: [[4, 0], [1, 1], [3, 0], [2, 1], [5, 0], [1, 2]],
    labels: ["cost", "kind"], units: ["", ""], metadata: {}, cat_levels: { 1: ["bolt", "nut", "washer"] },
  },
};

beforeEach(() => {
  vi.stubGlobal("ResizeObserver", MockResizeObserver);
  vi.mocked(exportStatplotFigure).mockResolvedValue(undefined);
  useApp.setState({
    theme: "dark", accent: "violet", datasets: [DS], activeId: "pp", selection: null, yKeys: [0], xKey: null,
    seriesOrder: null, statStageSeed: null, statMarks: {}, statPicks: {}, history: [], future: [],
  });
});

describe("Pareto in the Statistics stage", () => {
  it("counts the rows of the picked category, then sums a value column, and exports it", async () => {
    render(<StatStage />);
    await userEvent.click(screen.getByRole("radio", { name: "Pareto" }));
    await userEvent.selectOptions(screen.getByRole("combobox", { name: "category" }), "(pick one)");
    await waitFor(() => expect(screen.getByTestId("stat-stage-error")).toHaveTextContent(/pick a "group by" column/));
    await userEvent.selectOptions(screen.getByRole("combobox", { name: "category" }), "kind");
    await waitFor(() => expect(screen.queryByTestId("stat-stage-error")).toBeNull());
    expect(useApp.getState().statPicks).toMatchObject({ mode: "pareto", paretoSum: false });

    await userEvent.click(screen.getByRole("radio", { name: "Sum of" }));
    await userEvent.click(screen.getByRole("checkbox", { name: "table" }));
    expect(useApp.getState().statPicks).toMatchObject({ paretoSum: true, paretoTable: true });

    await userEvent.click(screen.getByRole("button", { name: /Export/ }));
    await waitFor(() => expect(vi.mocked(exportStatplotFigure).mock.calls.length).toBe(1));
    const spec = vi.mocked(exportStatplotFigure).mock.calls[0][0];
    expect(spec).toMatchObject({ kind: "pareto", data: [4, 1, 3, 2, 5, 1], labels: ["bolt", "nut", "bolt", "nut", "bolt", "washer"], y_label: "cost" });
    expect(spec.dist3).toMatchObject({ type: "pareto", count: false, table: true });
  });
});
