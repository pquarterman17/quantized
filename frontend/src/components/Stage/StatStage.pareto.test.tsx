// The Pareto mode through the real Statistics stage: the mode button, the category / bars / value /
// table controls, and Export, driven the way a user does (the request itself is pinned by
// statParetoParity.test.ts).

import { render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { beforeEach, describe, expect, it, vi } from "vitest";

import * as colorLib from "../../lib/color";
import { exportStatplotFigure } from "../../lib/api/figures";
import type { Dataset } from "../../lib/types";
import { useApp } from "../../store/useApp";
import StatStage from "./StatStage";
import { cancelExportDialog, confirmExportDialog } from "./statExportDialogTestUtil";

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
    statMode: true,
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
    expect(useApp.getState().statPicks).toMatchObject({ mode: "pareto" }); // "bars" is unset: the default (counting, here) is not a saved choice
    expect(useApp.getState().statPicks.paretoSum).toBeUndefined();

    await userEvent.click(screen.getByRole("radio", { name: "Sum of" }));
    await userEvent.click(screen.getByRole("checkbox", { name: "table" }));
    expect(useApp.getState().statPicks).toMatchObject({ paretoSum: true, paretoTable: true });

    await userEvent.click(screen.getByRole("button", { name: /Export/ }));

    await confirmExportDialog();
    await waitFor(() => expect(vi.mocked(exportStatplotFigure).mock.calls.length).toBe(1));
    const spec = vi.mocked(exportStatplotFigure).mock.calls[0][0];
    expect(spec).toMatchObject({ kind: "pareto", data: [4, 1, 3, 2, 5, 1], labels: ["bolt", "nut", "bolt", "nut", "bolt", "washer"], y_label: "cost" });
    expect(spec.dist3).toMatchObject({ type: "pareto", count: false, table: true });
  });

  it("sends only matplotlib-parsable colours, even when the theme's series colours are oklch()", async () => {
    document.documentElement.style.setProperty("--series-1", "oklch(0.7 0.15 300)");
    document.documentElement.style.setProperty("--series-2", "oklch(0.65 0.2 25)");
    // jsdom has no canvas colour engine: stand in for the browser's resolver, as exportStyles tests do.
    const spy = vi.spyOn(colorLib, "resolveToHex").mockImplementation((c) => (c.startsWith("oklch(0.7 ") ? "#8b5cf6" : c.startsWith("oklch") ? "#ef4444" : null));
    try {
      render(<StatStage />);
      await userEvent.click(screen.getByRole("radio", { name: "Pareto" }));
      await userEvent.selectOptions(screen.getByRole("combobox", { name: "category" }), "kind");
      await userEvent.click(screen.getByRole("button", { name: /Export/ }));
      await confirmExportDialog();
      await waitFor(() => expect(vi.mocked(exportStatplotFigure).mock.calls.length).toBe(1));
      const d3 = vi.mocked(exportStatplotFigure).mock.calls[0][0].dist3 as { bar_color: string; line_color: string };
      expect([d3.bar_color, d3.line_color]).toEqual(["#8b5cf6", "#ef4444"]);
      for (const c of [d3.bar_color, d3.line_color]) expect(c).toMatch(/^#[0-9a-f]{6}$/);
    } finally {
      spy.mockRestore();
      document.documentElement.style.removeProperty("--series-1");
      document.documentElement.style.removeProperty("--series-2");
    }
  });

  it("falls back to a hex colour when the browser cannot resolve the theme's", async () => {
    document.documentElement.style.setProperty("--series-1", "oklch(0.7 0.15 300)");
    try {
      render(<StatStage />);
      await userEvent.click(screen.getByRole("radio", { name: "Pareto" }));
      await userEvent.selectOptions(screen.getByRole("combobox", { name: "category" }), "kind");
      await userEvent.click(screen.getByRole("button", { name: /Export/ }));
      await confirmExportDialog();
      await waitFor(() => expect(vi.mocked(exportStatplotFigure).mock.calls.length).toBe(1));
      const d3 = vi.mocked(exportStatplotFigure).mock.calls[0][0].dist3 as { bar_color: string; line_color: string };
      for (const c of [d3.bar_color, d3.line_color]) expect(c).toMatch(/^#[0-9a-f]{6}$/);
    } finally {
      document.documentElement.style.removeProperty("--series-1");
    }
  });

  it("Export opens the File > Export dialog; its format choice is sent, and a summed table's request names its column (U1, C1)", async () => {
    render(<StatStage />);
    await userEvent.click(screen.getByRole("radio", { name: "Pareto" }));
    await userEvent.selectOptions(screen.getByRole("combobox", { name: "category" }), "kind");
    expect(screen.queryByRole("combobox", { name: "export format" })).toBeNull(); // the inline select is gone
    for (const fmt of ["svg", "png"]) {
      await userEvent.click(screen.getByRole("button", { name: /Export/ }));
      const keys = await confirmExportDialog({ fmt });
      expect(keys).toEqual(["fmt", "style", "dpi"]); // the same format / style / DPI fields as Plot > Export figure
      await waitFor(() => expect(vi.mocked(exportStatplotFigure).mock.calls.length).toBe(fmt === "svg" ? 1 : 2));
      expect(vi.mocked(exportStatplotFigure).mock.calls.at(-1)?.[0].fmt).toBe(fmt);
      await waitFor(() => expect(screen.getByRole("button", { name: /Export/ })).not.toBeDisabled());
    }
    await userEvent.click(screen.getByRole("radio", { name: "Sum of" }));
    await userEvent.click(screen.getByRole("button", { name: /Export/ }));
    await confirmExportDialog();
    await waitFor(() => expect(vi.mocked(exportStatplotFigure).mock.calls.length).toBe(3));
    expect(vi.mocked(exportStatplotFigure).mock.calls[2][0].dist3).toMatchObject({ count: false, value_label: "cost" });
    expect(vi.mocked(exportStatplotFigure).mock.calls[2][0].fmt).toBe("pdf"); // the dialog's default format
  });

  it("cancelling the Export dialog exports nothing", async () => {
    render(<StatStage />);
    await userEvent.click(screen.getByRole("radio", { name: "Pareto" }));
    await userEvent.selectOptions(screen.getByRole("combobox", { name: "category" }), "kind");
    await userEvent.click(screen.getByRole("button", { name: /Export/ }));
    await cancelExportDialog();
    await waitFor(() => expect(screen.getByRole("button", { name: /Export/ })).not.toBeDisabled());
    expect(vi.mocked(exportStatplotFigure)).not.toHaveBeenCalled();
  });

  it("offers only numeric columns to Sum of, and refuses a text column on screen", async () => {
    // "kind" is a text category stored as level codes: the value list leaves it out.
    render(<StatStage />);
    await userEvent.click(screen.getByRole("radio", { name: "Pareto" }));
    await userEvent.selectOptions(screen.getByRole("combobox", { name: "category" }), "kind");
    await userEvent.click(screen.getByRole("radio", { name: "Sum of" }));
    const value = screen.getByRole("combobox", { name: "value" });
    expect([...value.querySelectorAll("option")].map((o) => o.textContent)).toEqual(["cost"]);
    // A stale pick of the text column (saved before, or set by a script) draws nothing and says why.
    useApp.setState({ statPicks: { ...useApp.getState().statPicks, cols: { group: [1, "kind"], group2: null, value: [1, "kind"], facet: null, color: null } } });
    await waitFor(() => expect(screen.getByTestId("stat-stage-error")).toHaveTextContent(/"Sum of" needs a numeric column.*"kind"/));
    expect(vi.mocked(exportStatplotFigure)).not.toHaveBeenCalled();
  });

  it("the reference, its percent and the right title are controls, off by default, and reach the export (F-195, F-197)", async () => {
    render(<StatStage />);
    await userEvent.click(screen.getByRole("radio", { name: "Pareto" }));
    await userEvent.selectOptions(screen.getByRole("combobox", { name: "category" }), "kind");
    expect(screen.queryByRole("textbox", { name: "reference percent" })).toBeNull();
    await userEvent.click(screen.getByRole("checkbox", { name: "reference" }));
    const pct = screen.getByRole("textbox", { name: "reference percent" });
    expect(pct).toHaveValue("80");
    await userEvent.clear(pct);
    await userEvent.type(pct, "60{Enter}");
    const title = screen.getByRole("textbox", { name: "right axis title" });
    await userEvent.type(title, "Cumulative Frequency{Enter}");
    expect(useApp.getState().statPicks.dist2Extra).toEqual({ paretoCutoff: 60, paretoRightTitle: "Cumulative Frequency" });
    await userEvent.click(screen.getByRole("button", { name: /Export/ }));
    await confirmExportDialog();
    await waitFor(() => expect(vi.mocked(exportStatplotFigure).mock.calls.length).toBe(1));
    expect(vi.mocked(exportStatplotFigure).mock.calls[0][0].dist3).toMatchObject({ type: "pareto", cutoff: 60, right_label: "Cumulative Frequency" });
    // a percent outside 0..100 is refused by the field and keeps the last good value
    await userEvent.clear(pct);
    await userEvent.type(pct, "100{Enter}");
    expect(useApp.getState().statPicks.dist2Extra?.paretoCutoff).toBe(60);
    await userEvent.click(screen.getByRole("checkbox", { name: "reference" }));
    expect(useApp.getState().statPicks.dist2Extra).toEqual({ paretoRightTitle: "Cumulative Frequency" });
  });
});
