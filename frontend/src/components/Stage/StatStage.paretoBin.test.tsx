// The ParetoBin layout controls (F-920) through the real Statistics stage: three controls, each with a one-sentence
// tooltip, off by default, and every one reaches the export request.

import { render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { beforeEach, describe, expect, it, vi } from "vitest";

import { exportStatplotFigure } from "../../lib/api/figures";
import type { Dataset } from "../../lib/types";
import { useApp } from "../../store/useApp";
import StatStage from "./StatStage";
import { confirmExportDialog } from "./statExportDialogTestUtil";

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
    time: [1, 2, 3, 4],
    values: [[3, 0], [9, 1], [5, 2], [1, 3]],
    labels: ["cost", "kind"], units: ["", ""], metadata: {}, cat_levels: { 1: ["bolt", "nut", "washer", "Other"] },
  },
};

beforeEach(() => {
  vi.stubGlobal("ResizeObserver", MockResizeObserver);
  vi.mocked(exportStatplotFigure).mockResolvedValue(undefined);
  useApp.setState({
    statMode: true, theme: "dark", accent: "violet", datasets: [DS], activeId: "pp", selection: null, yKeys: [0], xKey: null,
    seriesOrder: null, statStageSeed: null, statMarks: {}, statPicks: {}, history: [], future: [],
  });
});

describe("Pareto ParetoBin layout controls", () => {
  it("are off by default, each has a one-sentence tooltip, and each reaches the export", async () => {
    render(<StatStage />);
    await userEvent.click(screen.getByRole("radio", { name: "Pareto" }));
    await userEvent.selectOptions(screen.getByRole("combobox", { name: "category" }), "kind");
    await userEvent.click(screen.getByRole("radio", { name: "Sum of" }));
    const order = screen.getByRole("checkbox", { name: "sheet order" });
    const line = screen.getByRole("checkbox", { name: "line on bars" });
    const top = screen.getByRole("textbox", { name: "right axis top" });
    expect(order).not.toBeChecked();
    expect(line).not.toBeChecked();
    expect(top).toHaveValue("");
    for (const el of [order.closest("label"), line.closest("label"), top.closest("label")]) {
      const tip = el?.getAttribute("title") ?? "";
      expect(tip.length).toBeGreaterThan(20);
      expect(tip.match(/[.!?](\s|$)/g)?.length ?? 0).toBeLessThanOrEqual(1); // one sentence
    }
    expect(useApp.getState().statPicks.dist2Extra).toBeUndefined();

    await userEvent.click(order);
    await userEvent.click(line);
    await userEvent.type(top, "110{Enter}");
    expect(useApp.getState().statPicks.dist2Extra).toEqual({ paretoKeepOrder: true, paretoCentreLine: true, paretoRightMax: 110 });
    await userEvent.click(screen.getByRole("button", { name: /Export/ }));
    await confirmExportDialog();
    await waitFor(() => expect(vi.mocked(exportStatplotFigure).mock.calls.length).toBe(1));
    const spec = vi.mocked(exportStatplotFigure).mock.calls[0][0];
    expect(spec.labels).toEqual(["bolt", "nut", "washer", "Other"]);
    expect(spec.dist3).toMatchObject({ type: "pareto", keep_order: true, centred: true, right_max: 110 });

    // a top below 100 is refused and keeps the last good value; blank returns to the default
    await userEvent.clear(top);
    await userEvent.type(top, "90{Enter}");
    expect(useApp.getState().statPicks.dist2Extra?.paretoRightMax).toBe(110);
    await userEvent.clear(top);
    await userEvent.tab();
    expect(useApp.getState().statPicks.dist2Extra?.paretoRightMax).toBeUndefined();
    await userEvent.click(order);
    await userEvent.click(line);
    expect(useApp.getState().statPicks.dist2Extra).toBeUndefined();
  });
});
