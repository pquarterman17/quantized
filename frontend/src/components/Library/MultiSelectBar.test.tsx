// Multi-select action bar (GUI_INTERACTION_PLAN #13 sub-item 3): appears at
// >=2 selected rows, every button dispatches an EXISTING bulk operation.
// askParams (Move/Tag's prompts) and the CSV exporter are mocked exactly like
// folderOps.test.ts — these ops are the SAME primitives it already covers.

import { act, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";

import MultiSelectBar from "./MultiSelectBar";
import { exportConsolidated } from "../../lib/api";
import { datasetCombineSeparateActions } from "../../lib/combineSeparateActions";
import { resolveLabel } from "../../lib/contextActions";
import { datasetActions } from "../../lib/datasetContextActions";
import type { Dataset, DataStruct, FolderNode } from "../../lib/types";
import { useApp } from "../../store/useApp";
import { useToasts } from "../../store/toasts";
import { askParams, type ParamValues } from "../overlays/ParamDialog";
import { useCombineDialog } from "../../store/combineDialog";

vi.mock("../../lib/api", () => ({ exportConsolidated: vi.fn() }));
vi.mock("../overlays/ParamDialog", () => ({ askParams: vi.fn() }));

const raw: DataStruct = { time: [1, 2], values: [[1], [2]], labels: ["m"], units: ["emu"], metadata: {} };
const ds = (id: string): Dataset => ({ id, name: `${id}.dat`, data: raw });
const fld = (id: string, name: string): FolderNode => ({ id, name, parentId: null, order: 0 });

beforeEach(() => {
  vi.clearAllMocks();
  useCombineDialog.setState({ seed: null });
  const s = useApp.getState();
  useApp.setState({
    datasets: [ds("a"), ds("b"), ds("c")],
    folders: [fld("grp", "Grp")],
    activeId: "a",
    selectedIds: ["a", "b"],
    plotWindows: [s.plotWindows[0]],
    focusedWindowId: s.plotWindows[0].id,
  });
});

describe("MultiSelectBar visibility", () => {
  it("is absent below 2 selected", () => {
    useApp.setState({ selectedIds: ["a"] });
    const { container } = render(<MultiSelectBar />);
    expect(container.firstChild).toBeNull();
  });

  it("shows the count at >=2 selected", () => {
    render(<MultiSelectBar />);
    expect(screen.getByText("2 selected")).toBeInTheDocument();
  });
});

describe("MultiSelectBar actions dispatch the existing bulk operations", () => {
  // UX8-C: this is "Overlay in one plot" -- a live graph with a legend, not
  // the legend-less composite panel window it used to open.
  it("Overlay lands ONE live graph over the selection: legend by file stem, unit on the Y title", async () => {
    render(<MultiSelectBar />);
    fireEvent.click(screen.getByText("Overlay"));
    await waitFor(() => expect(useApp.getState().datasets).toHaveLength(4));
    const s = useApp.getState();
    const graph = s.datasets.find((d) => d.linkedCurves)!;
    expect(graph.linkedCurves!.map((c) => c.datasetId)).toEqual(["a", "b"]);
    expect(graph.data.labels).toEqual(["a", "b"]); // "a.dat" -> "a"
    expect(graph.data.units).toEqual(["emu", "emu"]); // the data keeps its unit
    expect(graph.data.metadata.legend_unit_on_axis).toBe(true); // the legend omits it
    expect(s.yAxisLabel).toBe("m (emu)");
    expect(s.activeId).toBe(graph.id);
    expect(s.plotWindows.some((w) => w.kind === "panel")).toBe(false);
  });

  it("Move prompts a folder pick, then moves every selected id there", async () => {
    vi.mocked(askParams).mockResolvedValue({ folder: "Grp" });
    render(<MultiSelectBar />);
    fireEvent.click(screen.getByText("Move"));
    await waitFor(() => {
      expect(useApp.getState().datasets.find((d) => d.id === "a")!.folderId).toBe("grp");
    });
    expect(useApp.getState().datasets.find((d) => d.id === "b")!.folderId).toBe("grp");
    expect(useApp.getState().datasets.find((d) => d.id === "c")!.folderId).toBeUndefined();
  });

  it("Move takes the workbooks along, so the rows really move, as one undo step", async () => {
    const book = (id: string, workbookId: string): Dataset => ({ ...ds(id), workbookId });
    useApp.setState({
      datasets: [book("a", "wa"), book("b", "wb"), book("c", "wc"), book("c2", "wc")],
      workbooks: [{ id: "wa", name: "a" }, { id: "wb", name: "b" }, { id: "wc", name: "c" }],
      selectedIds: ["a", "b", "c"], history: [],
    });
    useToasts.setState({ toasts: [] });
    vi.mocked(askParams).mockResolvedValue({ folder: "Grp" });
    render(<MultiSelectBar />);
    fireEvent.click(screen.getByText("Move"));
    await waitFor(() => expect(useApp.getState().workbooks.map((w) => w.folderId)).toEqual(["grp", "grp", undefined]));
    expect(useApp.getState().datasets.map((d) => d.folderId)).toEqual(["grp", "grp", undefined, undefined]);
    expect(useToasts.getState().toasts.map((t) => t.msg)).toEqual(["1 sheet stays with its workbook", 'moved 2 dataset(s) to "Grp"']);
    expect(useApp.getState().history).toHaveLength(1);
    useApp.getState().undo();
    expect(useApp.getState().workbooks.map((w) => w.folderId)).toEqual([undefined, undefined, undefined]);
  });

  it("Move lists every folder by its path, two of one name apart", async () => {
    useApp.setState({ folders: [fld("grp", "Grp"), { ...fld("in", "Runs"), parentId: "grp" }, fld("twin", "Grp")] });
    vi.mocked(askParams).mockResolvedValue({ folder: "Grp (2)" });
    render(<MultiSelectBar />);
    fireEvent.click(screen.getByText("Move"));
    await waitFor(() => expect(useApp.getState().datasets.find((d) => d.id === "a")!.folderId).toBe("twin"));
    expect(vi.mocked(askParams).mock.calls[0]![1]).toEqual([expect.objectContaining({ options: ["(top level)", "Grp", "Grp › Runs", "Grp (2)"] })]);
  });

  it("Move to top level clears folderId", async () => {
    useApp.setState({ datasets: [{ ...ds("a"), folderId: "grp" }, { ...ds("b"), folderId: "grp" }, ds("c")] });
    vi.mocked(askParams).mockResolvedValue({ folder: "(top level)" });
    render(<MultiSelectBar />);
    fireEvent.click(screen.getByText("Move"));
    await waitFor(() => {
      expect(useApp.getState().datasets.find((d) => d.id === "a")!.folderId).toBeUndefined();
    });
  });

  it("Tag adds the entered tag to every selected dataset", async () => {
    vi.mocked(askParams).mockResolvedValue({ tag: "MvsH" });
    render(<MultiSelectBar />);
    fireEvent.click(screen.getByText("Tag"));
    await waitFor(() => {
      expect(useApp.getState().datasets.find((d) => d.id === "a")!.tags).toEqual(["MvsH"]);
    });
    expect(useApp.getState().datasets.find((d) => d.id === "b")!.tags).toEqual(["MvsH"]);
    expect(useApp.getState().datasets.find((d) => d.id === "c")!.tags ?? []).toEqual([]);
  });

  it("Tag is undoable as exactly ONE entry for the whole selection (PR L, L0.56)", async () => {
    useApp.setState({ history: [] });
    vi.mocked(askParams).mockResolvedValue({ tag: "MvsH" });
    render(<MultiSelectBar />);
    fireEvent.click(screen.getByText("Tag"));
    await waitFor(() => expect(useApp.getState().history).toHaveLength(1));
    useApp.getState().undo();
    expect(useApp.getState().datasets.find((d) => d.id === "a")!.tags ?? []).toEqual([]);
    expect(useApp.getState().datasets.find((d) => d.id === "b")!.tags ?? []).toEqual([]);
  });

  it("Tag's toast reports the LIVE-applied count, not the stale selection size, when a selected dataset vanishes while the dialog is open (adversarial-review P2)", async () => {
    useApp.setState({ history: [] });
    useToasts.setState({ toasts: [] });
    let resolveDialog: (v: ParamValues | null) => void = () => {};
    vi.mocked(askParams).mockReturnValue(new Promise((resolve) => { resolveDialog = resolve; }));
    render(<MultiSelectBar />);
    fireEvent.click(screen.getByText("Tag"));
    // "b" is removed (deleted/trashed) while the Tag dialog is still open.
    useApp.setState({ datasets: useApp.getState().datasets.filter((d) => d.id !== "b") });
    resolveDialog({ tag: "MvsH" });
    await waitFor(() => expect(useApp.getState().history).toHaveLength(1));
    expect(useApp.getState().datasets.find((d) => d.id === "a")!.tags).toEqual(["MvsH"]);
    expect(useToasts.getState().toasts.map((t) => t.msg)).toEqual(['tagged 1 dataset(s) "MvsH"']);
  });

  it("a blank tag entry does nothing", async () => {
    // A blank entry changes nothing, so there is no state to wait on for it
    // alone. Tag again with a real value and wait for THAT to land: the two
    // runs settle in order, so by then the blank one has finished too.
    useToasts.setState({ toasts: [] });
    vi.mocked(askParams).mockResolvedValueOnce({ tag: "   " }).mockResolvedValueOnce({ tag: "MvsH" });
    render(<MultiSelectBar />);
    fireEvent.click(screen.getByText("Tag"));
    fireEvent.click(screen.getByText("Tag"));
    await waitFor(() => expect(useApp.getState().history).toHaveLength(1));
    expect(useApp.getState().datasets.find((d) => d.id === "a")!.tags).toEqual(["MvsH"]);
    expect(useToasts.getState().toasts.map((t) => t.msg)).toEqual(['tagged 2 dataset(s) "MvsH"']);
  });

  it("Export sends the selected ids to the consolidated exporter", async () => {
    vi.mocked(exportConsolidated).mockResolvedValue(undefined);
    render(<MultiSelectBar />);
    fireEvent.click(screen.getByText("Export"));
    // Done once the export reports itself; then check what was sent.
    await waitFor(() =>
      expect(useToasts.getState().toasts.some((t) => t.msg.startsWith("exported 2 dataset(s)"))).toBe(true),
    );
    expect(exportConsolidated).toHaveBeenCalledWith({
      datasets: [
        { dataset: raw, name: "a.dat" },
        { dataset: raw, name: "b.dat" },
      ],
      filename: "selection-2.csv",
    }, expect.any(AbortSignal));
  });

  it("takes each command's name and on/off rule from the row menu's registry", () => {
    render(<MultiSelectBar />);
    const target = { dataset: ds("a"), active: false, selected: true, selectedIds: ["a", "b"], canMoveUp: false, canMoveDown: false, onRename: () => {}, onAddTag: () => {} };
    const named = (id: string) => resolveLabel(datasetActions.concat(datasetCombineSeparateActions).find((a) => a.id === id)!, target);
    expect(screen.getByRole("group", { name: "Selected rows" })).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Overlay" })).toHaveAttribute("title", named("dataset.plotSelectedTogether"));
    expect(screen.getByRole("button", { name: "Combine into workbook" })).toHaveAttribute("title", named("dataset.combine"));
    expect(screen.getByRole("button", { name: "Delete" })).toHaveAttribute("title", named("dataset.removeSelected"));
    expect(screen.getByRole("button", { name: "Add to graph" })).toHaveAttribute("title", "Add 2 to current graph");
    // No graph: the row menu greys "Add to current graph" with a reason, and so does the bar, at once.
    act(() => useApp.setState({ activeId: null, focusedWindowId: null }));
    const add = screen.getByRole("button", { name: "Add to graph" });
    expect(add).toHaveAttribute("aria-disabled", "true");
    expect(add).toHaveAccessibleDescription(/No graph is open/);
  });

  it("Clear empties the multi-selection", () => {
    render(<MultiSelectBar />);
    fireEvent.click(screen.getByText("Clear"));
    expect(useApp.getState().selectedIds).toEqual([]);
  });

  it("Clear hands the keyboard focus to the list's current row", () => {
    render(<aside className="qzk-library"><div role="treeitem" tabIndex={-1} /><div role="treeitem" tabIndex={0}>row</div><MultiSelectBar /></aside>);
    screen.getByText("Clear").focus();
    fireEvent.click(screen.getByText("Clear"));
    expect(screen.queryByText("Clear")).toBeNull();
    expect(screen.getByText("row")).toHaveFocus();
  });

  // LIBRARY_WORKBOOK_UX_PLAN PR J slice 2 (L0.32-L0.34): seeds the Combine
  // dialog with the whole bar's selection — the same discoverable-from-the-
  // multi-selection entry point as Plot/Move/Tag/Export above.
  it("Combine opens the Combine dialog seeded with the whole selection", () => {
    render(<MultiSelectBar />);
    fireEvent.click(screen.getByText("Combine into workbook"));
    expect(useCombineDialog.getState().seed).toEqual({ workbookIds: [], worksheetIds: ["a", "b"] });
  });
});
