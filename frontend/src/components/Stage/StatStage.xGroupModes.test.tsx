// "X column 'Ctrl' is not drawn" in the three density-group modes (ridgeline, half / split violin, lollipop): each reads its groups through
// the same `resolveGroups` as box, so the offered X group is drawn there too, titled "Ctrl, Drug1, ...", saved, undoable and exported.

import { act, render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { beforeEach, describe, expect, it, vi } from "vitest";

import { exportStatplotFigure } from "../../lib/api/figures";
import { statsBox } from "../../lib/api";
import { statsRidgeline } from "../../lib/api/statsDist2";
import type { Dataset } from "../../lib/types";
import { parseWorkspace } from "../../lib/workspace";
import { serializeWorkspace } from "../../lib/workspaceSerialize";
import { useApp } from "../../store/useApp";
import StatStage from "./StatStage";
import { confirmExportDialog } from "./statExportDialogTestUtil";

vi.mock("../../lib/api", async (importOriginal) => ({ ...(await importOriginal<typeof import("../../lib/api")>()), statsBox: vi.fn() }));
vi.mock("../../lib/api/statsDist2", () => ({ statsMarginal: vi.fn(), statsRidgeline: vi.fn() }));
vi.mock("../../lib/api/figures", async (importOriginal) => ({ ...(await importOriginal<typeof import("../../lib/api/figures")>()), exportStatplotFigure: vi.fn() }));

class MockResizeObserver {
  observe(): void {}
  disconnect(): void {}
}

const GROUPS: Dataset = {
  id: "g1", name: "groups.csv",
  data: {
    time: [5.1, 4.8, 5.5, 5.0], values: [[6.2, 7.9], [6.8, 8.1], [6.0, 7.4], [7.1, 8.8]],
    labels: ["Drug1", "Drug2"], units: ["", ""], metadata: { x_column_name: "Ctrl", x_column_unit: "", technique: "generic" },
  },
};

// One bell per group over its own range: enough for the draws to settle without a backend.
const bell = (values: number[]) => {
  const lo = Math.min(...values) - 1, hi = Math.max(...values) + 1, mid = (lo + hi) / 2;
  const x = Array.from({ length: 21 }, (_, i) => lo + ((hi - lo) * i) / 20);
  return { n: values.length, x, density: x.map((v) => Math.exp(-((v - mid) ** 2))), bandwidth: 0.5 };
};

const show = (ds: Dataset) =>
  useApp.setState({
    statMode: true, theme: "dark", accent: "violet", datasets: [ds], activeId: ds.id, selection: null, yKeys: null, xKey: null,
    seriesOrder: null, statStageSeed: null, statMarks: {}, statPicks: {}, history: [], future: [],
  });

beforeEach(() => {
  vi.stubGlobal("ResizeObserver", MockResizeObserver);
  vi.mocked(statsBox).mockRejectedValue(new Error("offline"));
  vi.mocked(exportStatplotFigure).mockResolvedValue(undefined);
  vi.mocked(statsRidgeline).mockImplementation((async (values: number[][]) => ({
    bw: "scott", domain: [0, 10], d_max: 1, groups: values.map(bell),
  })) as never);
  show(GROUPS);
});

const exportedLabels = async () => {
  vi.mocked(exportStatplotFigure).mockClear();
  await userEvent.click(screen.getByRole("button", { name: /Export/ }));
  await confirmExportDialog();
  await waitFor(() => expect(vi.mocked(exportStatplotFigure).mock.calls.length).toBe(1));
  return vi.mocked(exportStatplotFigure).mock.calls[0][0];
};

describe.each([["Ridgeline", "ridgeline"], ["Half / split violin", "sideviolin"], ["Lollipop", "lollipop"]])("%s", (radio, kind) => {
  it("says the X column is not drawn, and one click draws it as the first group (saved, undoable, exported)", async () => {
    render(<StatStage />);
    await userEvent.click(screen.getByRole("radio", { name: radio }));
    expect(await screen.findByTestId("stat-x-column-note")).toHaveTextContent("X column 'Ctrl' is not drawn");
    expect((await exportedLabels()).labels).toEqual(["Drug1", "Drug2"]);

    await userEvent.click(screen.getByRole("button", { name: "Plot it as a group" }));
    expect(useApp.getState().statPicks.dist2Extra?.xBox).toEqual({ ds: "g1", x: "Ctrl", at: 0, left: null, right: "Drug1" });
    await waitFor(() => expect(screen.queryByTestId("stat-x-column-note")).toBeNull());
    expect(await screen.findByRole("checkbox", { name: "X column box" })).toBeChecked();
    const spec = await exportedLabels();
    expect(spec.kind).toBe(kind);
    expect(spec.labels).toEqual(["Ctrl", "Drug1", "Drug2"]); // titled by name, never "col -1"
    expect(spec.data[0]).toEqual([5.1, 4.8, 5.5, 5.0]);

    // save and reopen: the same plot, the same group
    const s = useApp.getState();
    const text = serializeWorkspace({ ...s, plotWindows: s.windowsForSave() });
    act(() => useApp.getState().loadWorkspace(parseWorkspace(text)));
    expect(useApp.getState().statPicks.dist2Extra?.xBox?.x).toBe("Ctrl");

    act(() => useApp.getState().undo()); // ONE undo entry
    expect(useApp.getState().statPicks.dist2Extra?.xBox).toBeUndefined();
    expect(await screen.findByTestId("stat-x-column-note")).toBeInTheDocument();
  });

  it("is withheld for an Origin sheet, a sheet with no named X, and an X column of another unit", async () => {
    for (const data of [
      { ...GROUPS.data, metadata: { ...GROUPS.data.metadata, origin_book: "Book1" } },
      { ...GROUPS.data, metadata: { technique: "generic" } },
      { ...GROUPS.data, units: ["emu", "emu"], metadata: { ...GROUPS.data.metadata, x_column_unit: "Oe" } },
    ]) {
      show({ ...GROUPS, data });
      const { unmount } = render(<StatStage />);
      await userEvent.click(screen.getByRole("radio", { name: radio }));
      await new Promise((r) => setTimeout(r, 50));
      expect(screen.queryByTestId("stat-x-column-note")).toBeNull();
      unmount();
    }
  });
});

describe("split violin", () => {
  it("pairs groups by a 'then by' column, so it draws no per-channel group and offers none (its plot refuses first)", async () => {
    useApp.setState((s) => ({ statPicks: { ...s.statPicks, mode: "sideviolin", violinSide: "split" } }));
    render(<StatStage />);
    await screen.findByRole("radio", { name: "Half / split violin" });
    await new Promise((r) => setTimeout(r, 80));
    expect(screen.queryByTestId("stat-x-column-note")).toBeNull();
  });
});
