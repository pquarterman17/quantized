// The Statistics stage's two one-click notices, through the real stage and store: "X column 'Ctrl' is not drawn" with "Plot it as a
// group" (a plain sheet's first numeric column), and the Pareto of a tallied sheet that sums its column by default, with "Count rows".
// Each choice is saved in the plot's picks (so it rides the workspace) and is one undo entry.

import { act, render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { beforeEach, describe, expect, it, vi } from "vitest";

import { exportStatplotFigure } from "../../lib/api/figures";
import { statsBox } from "../../lib/api";
import type { Dataset } from "../../lib/types";
import { useApp } from "../../store/useApp";
import StatStage from "./StatStage";
import { confirmExportDialog } from "./statExportDialogTestUtil";

vi.mock("../../lib/api", async (importOriginal) => ({ ...(await importOriginal<typeof import("../../lib/api")>()), statsBox: vi.fn() }));
vi.mock("../../lib/api/figures", async (importOriginal) => ({ ...(await importOriginal<typeof import("../../lib/api/figures")>()), exportStatplotFigure: vi.fn() }));

class MockResizeObserver {
  observe(): void {}
  disconnect(): void {}
}

// Ctrl,Drug1,Drug2 as the CSV importer leaves it: the first numeric column is X.
const GROUPS: Dataset = {
  id: "g1", name: "groups.csv",
  data: {
    time: [5.1, 4.8, 5.5, 5.0], values: [[6.2, 7.9], [6.8, 8.1], [6.0, 7.4], [7.1, 8.8]],
    labels: ["Drug1", "Drug2"], units: ["", ""], metadata: { x_column_name: "Ctrl", x_column_unit: "", technique: "generic" },
  },
};
// Defect,Count: a text first column, so Count is a channel and the rows are numbered.
const tally = (defects: string[], counts: number[]): Dataset => {
  const levels = [...new Set(defects)]; // levels-allowlist: a test fixture's own level list
  return {
    id: "t1", name: "tally.csv",
    data: {
      time: defects.map((_, i) => i + 1), values: defects.map((d, i) => [counts[i], levels.indexOf(d)]),
      labels: ["Count", "Defect"], units: ["", ""], metadata: { x_column_name: "Sample Index" }, cat_levels: { 1: levels },
    },
  };
};

// The segmented control sits in a <label>"bars", which lends its text to a radio's accessible name: find the button by its own text.
const bars = (name: "Count" | "Sum of") => screen.getAllByRole("radio").filter((r) => r.textContent === name)[0];

const show = (ds: Dataset) =>
  useApp.setState({
    statMode: true, theme: "dark", accent: "violet", datasets: [ds], activeId: ds.id, selection: null, yKeys: null, xKey: null,
    seriesOrder: null, statStageSeed: null, statMarks: {}, statPicks: {}, history: [], future: [],
  });

beforeEach(() => {
  vi.stubGlobal("ResizeObserver", MockResizeObserver);
  vi.mocked(statsBox).mockRejectedValue(new Error("offline")); // the box stats are computed locally
  vi.mocked(exportStatplotFigure).mockResolvedValue(undefined);
  show(GROUPS);
});

describe("X column 'Ctrl' is not drawn", () => {
  it("says so on a plain sheet's box plot, and one click draws the column as the first group (saved, undoable)", async () => {
    const { container } = render(<StatStage />);
    const note = await screen.findByTestId("stat-x-column-note");
    expect(note).toHaveTextContent("X column 'Ctrl' is not drawn");
    expect(useApp.getState().statPicks.dist2Extra).toBeUndefined(); // nothing is chosen for the user

    await userEvent.click(screen.getByRole("button", { name: "Plot it as a group" }));
    expect(useApp.getState().statPicks.dist2Extra?.xBox).toEqual({ ds: "g1", x: "Ctrl", at: 0, left: null, right: "Drug1" });
    await waitFor(() => expect(screen.queryByTestId("stat-x-column-note")).toBeNull());
    // the three groups are boxes of this plot, and the checkbox that takes the column out again is on the toolbar
    expect(await screen.findByRole("checkbox", { name: "X column box" })).toBeChecked();
    await waitFor(() => expect(container.querySelector("canvas")).not.toBeNull());

    act(() => useApp.getState().undo()); // ONE undo entry
    expect(useApp.getState().statPicks.dist2Extra?.xBox).toBeUndefined();
    expect(await screen.findByTestId("stat-x-column-note")).toBeInTheDocument();
  });

  it("is exported with the Ctrl group in the figure, labelled by its own name", async () => {
    render(<StatStage />);
    await userEvent.click(await screen.findByRole("button", { name: "Plot it as a group" }));
    await waitFor(() => expect(screen.queryByTestId("stat-x-column-note")).toBeNull());
    await userEvent.click(screen.getByRole("button", { name: /Export/ }));
    await confirmExportDialog();
    await waitFor(() => expect(vi.mocked(exportStatplotFigure).mock.calls.length).toBe(1));
    const spec = vi.mocked(exportStatplotFigure).mock.calls[0][0];
    expect(spec.labels).toEqual(["Ctrl", "Drug1", "Drug2"]);
    expect(spec.y_label).toBe("Ctrl, Drug1, Drug2"); // never "col -1"
  });

  it("offers nothing when grouped by a column, on another plot type, or for an X column of another unit", async () => {
    const { unmount } = render(<StatStage />);
    await screen.findByTestId("stat-x-column-note");
    await userEvent.click(screen.getByRole("radio", { name: "Histogram" }));
    await waitFor(() => expect(screen.queryByTestId("stat-x-column-note")).toBeNull());
    unmount();
    show({ ...GROUPS, data: { ...GROUPS.data, units: ["emu", "emu"], metadata: { ...GROUPS.data.metadata, x_column_unit: "Oe" } } });
    render(<StatStage />);
    await screen.findByRole("radio", { name: "Box" });
    await new Promise((r) => setTimeout(r, 50));
    expect(screen.queryByTestId("stat-x-column-note")).toBeNull();
  });
});

describe("Pareto of a tallied sheet", () => {
  const pick = async () => {
    const view = render(<StatStage />);
    await userEvent.click(screen.getByRole("radio", { name: "Pareto" }));
    await userEvent.selectOptions(screen.getByRole("combobox", { name: "category" }), "Defect");
    return view;
  };

  it("sums the Count column by default, says so, and offers the rows back", async () => {
    show(tally(["Scratch", "Dent", "Chip"], [42, 31, 12]));
    await pick();
    const note = await screen.findByTestId("stat-pareto-auto-note");
    expect(note).toHaveTextContent("Summed 'Count'");
    expect(bars("Sum of")).toBeChecked();
    expect(useApp.getState().statPicks.paretoSum).toBeUndefined(); // the default is not a saved choice

    await userEvent.click(screen.getByRole("button", { name: /Export/ }));
    await confirmExportDialog();
    await waitFor(() => expect(vi.mocked(exportStatplotFigure).mock.calls.length).toBe(1));
    const spec = vi.mocked(exportStatplotFigure).mock.calls[0][0];
    expect(spec).toMatchObject({ kind: "pareto", data: [42, 31, 12], labels: ["Scratch", "Dent", "Chip"], y_label: "Count" });

    await userEvent.click(screen.getByRole("button", { name: "Count rows" }));
    expect(useApp.getState().statPicks.paretoSum).toBe(false); // now it is the user's choice, saved
    await waitFor(() => expect(screen.queryByTestId("stat-pareto-auto-note")).toBeNull());
    expect(bars("Count")).toBeChecked();
    expect(await screen.findByText(/every bar is 1/)).toBeInTheDocument(); // and the plain count says why its bars are all 1

    act(() => useApp.getState().undo()); // back to the default
    expect(useApp.getState().statPicks.paretoSum).toBeUndefined();
    expect(await screen.findByTestId("stat-pareto-auto-note")).toBeInTheDocument();
  });

  it("keeps counting rows when a category repeats, and honours a saved choice", async () => {
    show(tally(["Scratch", "Dent", "Scratch", "Chip"], [4, 3, 2, 1]));
    const first = await pick();
    await waitFor(() => expect(bars("Count")).toBeChecked());
    expect(screen.queryByTestId("stat-pareto-auto-note")).toBeNull();
    first.unmount();

    show({ ...tally(["Scratch", "Dent", "Chip"], [42, 31, 12]) });
    useApp.setState({ statPicks: { mode: "pareto", paretoSum: false } }); // the user counted rows on purpose
    render(<StatStage />);
    await screen.findByRole("combobox", { name: "category" });
    expect(screen.queryByTestId("stat-pareto-auto-note")).toBeNull();
    expect(bars("Count")).toBeChecked();
  });
});
