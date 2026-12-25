import { act, fireEvent, render, renderHook, screen, waitFor } from "@testing-library/react";
import { useState } from "react";
import { beforeEach, describe, expect, it, vi } from "vitest";

import LibraryWorkspace from "./LibraryWorkspace";
import ToolWindow from "../overlays/ToolWindow";
import { useGlobalShortcuts } from "../../useGlobalShortcuts";
import { useShapeEdit } from "../Stage/useShapeEdit";
import { pressEscape } from "../../test/pressEscape";
import { createPageDocument } from "../../lib/pageDocumentActions";
import type { Dataset } from "../../lib/types";
import { clearThumbnailCache } from "../../lib/thumbnailCache";
import { useApp } from "../../store/useApp";
import { askConfirm } from "../overlays/ConfirmDialog";
import ContextMenu from "../overlays/ContextMenu";
import { clickMenuItem, findMenuItem } from "../../test/contextMenuNav";
import { saveLibraryBrowserLayout } from "../../lib/libraryViewPrefs";

vi.mock("../overlays/ConfirmDialog", () => ({ askConfirm: vi.fn() }));

const worksheet = (id: string, workbookId: string): Dataset => ({
  id,
  workbookId,
  name: `${id}.csv`,
  data: {
    time: [0, 1, 2],
    values: [[1, 4], [2, 5], [3, 6]],
    labels: ["Field", "Moment"],
    units: ["T", "emu"],
    metadata: {},
  },
});

beforeEach(() => {
  saveLibraryBrowserLayout("tiles");
  useApp.setState({
    datasets: [],
    folders: [],
    workbooks: [],
    originFigures: [],
    editableFigures: [],
    figureDocs: [],
    pages: [],
    reports: [],
    selectedIds: [],
    librarySelection: null,
    activeId: null,
    expandedFolders: [],
    expandedWorkbookIds: [],
    revealTarget: null,
    workbookLastChild: {},
    figurePageOpen: false,
    cmdkOpen: false,
    confirmRemove: false,
  });
});

describe("LibraryWorkspace — PR E wide Tile browser", () => {
  it("browses a workbook in place and shows an honest table preview, not an inferred plot", () => {
    useApp.setState({
      workbooks: [{ id: "w1", name: "Magnetic sweep" }],
      datasets: [worksheet("run-1", "w1")],
    });
    render(<LibraryWorkspace onClose={vi.fn()} />);

    fireEvent.click(screen.getByRole("listitem", { name: "Magnetic sweep, Workbook" }));
    expect(useApp.getState().librarySelection).toEqual({ kind: "workbook", id: "w1" });
    expect(screen.getByRole("list", { name: "Magnetic sweep items" })).toBeInTheDocument();
    expect(screen.getByLabelText("Data preview for run-1.csv")).toBeInTheDocument();
    expect(screen.getByText("Field")).toBeInTheDocument();
    expect(screen.getByText(/Worksheet · 3 × 2/)).toBeInTheDocument();
  });

  it("single-click selects a child without changing the active graph; double-click opens it", () => {
    useApp.setState({
      workbooks: [{ id: "w1", name: "Run" }],
      datasets: [worksheet("a", "w1")],
      librarySelection: { kind: "workbook", id: "w1" },
      activeId: null,
    });
    render(<LibraryWorkspace onClose={vi.fn()} />);
    const tile = screen.getByRole("listitem", { name: "a.csv, Worksheet" });

    fireEvent.click(tile);
    expect(useApp.getState().selectedIds).toEqual(["a"]);
    expect(useApp.getState().activeId).toBeNull();

    fireEvent.doubleClick(tile);
    expect(useApp.getState().activeId).toBe("a");
  });

  it("Ctrl-click on a tile selects it without navigating into it", () => {
    useApp.setState({
      workbooks: [{ id: "w1", name: "Run" }],
      datasets: [worksheet("a", "w1"), worksheet("b", "w1")],
      librarySelection: { kind: "workbook", id: "w1" },
      activeId: null,
    });
    render(<LibraryWorkspace onClose={vi.fn()} />);
    fireEvent.click(screen.getByRole("listitem", { name: "a.csv, Worksheet" }), { ctrlKey: true });
    fireEvent.click(screen.getByRole("listitem", { name: "b.csv, Worksheet" }), { ctrlKey: true });
    expect(useApp.getState().selectedIds).toEqual(["a", "b"]);
    expect(useApp.getState().activeId).toBeNull();
    expect(screen.getByRole("list", { name: "Run items" })).toBeInTheDocument();
  });

  it("Escape returns to the unchanged plot and posts a canonical reveal target", async () => {
    const onClose = vi.fn();
    useApp.setState({
      workbooks: [{ id: "w1", name: "Run" }],
      datasets: [worksheet("a", "w1")],
      selectedIds: ["a"],
      activeId: "a",
    });
    render(<LibraryWorkspace onClose={onClose} />);

    await pressEscape(screen.getByLabelText("Library browser"));
    expect(onClose).toHaveBeenCalledOnce();
    expect(useApp.getState().revealTarget).toBe("worksheet:a");
    expect(useApp.getState().activeId).toBe("a");
  });

  // OWNER DECISION (Paige, 2026-08-16, PR #145 review follow-up): opening a
  // node whose visible result is a STAGE plot also returns to the plot —
  // otherwise the open happens invisibly behind the tiles. Overlay opens
  // (pages/reports/publication figures) keep the workspace open, and plain
  // browsing (folders) never closes it.
  it("opening a worksheet tile returns to the graph (stage-target open)", () => {
    const onClose = vi.fn();
    useApp.setState({
      workbooks: [{ id: "w1", name: "Run" }],
      datasets: [worksheet("a", "w1")],
      librarySelection: { kind: "workbook", id: "w1" },
    });
    render(<LibraryWorkspace onClose={onClose} />);
    const tile = screen.getByRole("listitem", { name: "a.csv, Worksheet" });

    fireEvent.doubleClick(tile);
    expect(useApp.getState().activeId).toBe("a"); // the open happened…
    expect(onClose).toHaveBeenCalledOnce(); // …and it is VISIBLE: back to the plot
    expect(useApp.getState().revealTarget).toBe("worksheet:a"); // revealed in the tree
  });

  it("Enter on a workbook tile resolves its remembered child and returns to the graph", () => {
    const onClose = vi.fn();
    useApp.setState({
      workbooks: [{ id: "w1", name: "Run" }],
      datasets: [worksheet("a", "w1")],
    });
    render(<LibraryWorkspace onClose={onClose} />);
    const tile = screen.getByRole("listitem", { name: "Run, Workbook" });
    tile.focus();
    fireEvent.keyDown(tile, { key: "Enter" });
    expect(useApp.getState().activeId).toBe("a"); // L0.6 first-worksheet fallback
    expect(onClose).toHaveBeenCalledOnce();
  });

  it("opening an overlay-target tile (figure page) keeps the project open", () => {
    const onClose = vi.fn();
    useApp.setState({
      pages: [createPageDocument({ id: "pg1", name: "Summary Page", rows: 1, cols: 1 })],
    });
    render(<LibraryWorkspace onClose={onClose} />);
    const tile = screen.getByRole("listitem", { name: "Summary Page, Figure page" });

    fireEvent.doubleClick(tile);
    expect(useApp.getState().figurePageOpen).toBe(true); // the overlay opened above
    expect(onClose).not.toHaveBeenCalled(); // the workspace stays for more browsing
  });

  it("Delete on a focused artifact tile deletes it to the Trash", async () => {
    useApp.setState({ pages: [createPageDocument({ id: "pg1", name: "Summary Page", rows: 1, cols: 1 })] });
    render(<LibraryWorkspace onClose={vi.fn()} />);
    const tile = screen.getByRole("listitem", { name: "Summary Page, Figure page" });
    tile.focus();

    fireEvent.keyDown(tile, { key: "Delete" });
    await waitFor(() => expect(useApp.getState().pages).toHaveLength(0));
    expect(askConfirm).not.toHaveBeenCalled();
    expect(useApp.getState().trash.map((e) => e.kind)).toContain("page");
  });

  it("a page tile renders its generated thumbnail through the canonical cache pipe (E-c1)", async () => {
    clearThumbnailCache();
    useApp.setState({
      pages: [createPageDocument({ id: "pg1", name: "Summary Page", rows: 1, cols: 2 })],
    });
    render(<LibraryWorkspace onClose={vi.fn()} />);

    const img = await screen.findByAltText("Preview of Summary Page");
    expect(img).toHaveAttribute("src", expect.stringContaining("data:image/svg+xml"));
  });

  it("a report tile renders a natural content preview (E-c2)", async () => {
    useApp.setState({
      reports: [{ id: "rep1", name: "Fit report", datasetId: null, report: { title: "R", sections: [] } }],
    });
    render(<LibraryWorkspace onClose={vi.fn()} />);
    expect(await screen.findByAltText("Preview of Fit report")).toHaveAttribute("src", expect.stringContaining("data:image/svg+xml"));
    expect(screen.getByText("Report")).toBeInTheDocument();
  });

  it("right-clicks an artifact tile into the shared lifecycle menu", () => {
    useApp.setState({
      pages: [createPageDocument({ id: "pg1", name: "Summary Page", rows: 1, cols: 1 })],
    });
    render(<LibraryWorkspace onClose={vi.fn()} />);

    fireEvent.contextMenu(screen.getByRole("listitem", { name: "Summary Page, Figure page" }));
    expect(screen.getByRole("menuitem", { name: "Open" })).toBeEnabled();
    expect(screen.getByRole("menuitem", { name: "Rename…" })).toBeEnabled();
    expect(screen.getByRole("menuitem", { name: "Duplicate" })).toBeEnabled();
    expect(screen.getByRole("menuitem", { name: "Delete" })).toBeEnabled();
  });

  it("browsing never closes the project: folder open is a disclosure toggle, not a stage target", () => {
    const onClose = vi.fn();
    useApp.setState({
      folders: [{ id: "f1", name: "Growth", parentId: null, order: 0 }],
      workbooks: [{ id: "w1", name: "Run", folderId: "f1" }],
      datasets: [worksheet("a", "w1")],
    });
    render(<LibraryWorkspace onClose={onClose} />);
    const folderTile = screen.getByRole("listitem", { name: "Growth, Folder" });
    fireEvent.click(folderTile); // browse in
    expect(onClose).not.toHaveBeenCalled();
    expect(screen.getByRole("listitem", { name: "Run, Workbook" })).toBeInTheDocument();

    // Double-click on the folder itself (via breadcrumb-back first): open =
    // toggleFolderExpanded — sidebar disclosure, nothing stage-bound.
    fireEvent.click(screen.getByRole("button", { name: "Project" })); // breadcrumb to root
    fireEvent.doubleClick(screen.getByRole("listitem", { name: "Growth, Folder" }));
    expect(onClose).not.toHaveBeenCalled();
    expect(useApp.getState().expandedFolders).toContain("f1"); // the toggle ran
  });

  it("keeps one keyboard entry tile and moves focus with arrow keys", () => {
    useApp.setState({
      workbooks: [{ id: "w1", name: "Run" }],
      datasets: [worksheet("a", "w1"), worksheet("b", "w1")],
      librarySelection: { kind: "workbook", id: "w1" },
    });
    render(<LibraryWorkspace onClose={vi.fn()} />);
    const first = screen.getByRole("listitem", { name: "a.csv, Worksheet" });
    const second = screen.getByRole("listitem", { name: "b.csv, Worksheet" });
    expect(first).toHaveAttribute("tabindex", "0");
    first.focus();
    fireEvent.keyDown(first, { key: "ArrowRight" });
    expect(second).toHaveFocus();
  });

  it("Delete removes the focused worksheet instead of an unrelated selection", () => {
    useApp.setState({
      workbooks: [{ id: "w1", name: "Run" }],
      datasets: [worksheet("a", "w1"), worksheet("b", "w1")],
      selectedIds: ["a"],
    });
    render(<LibraryWorkspace onClose={vi.fn()} />);

    const second = screen.getByRole("listitem", { name: "b.csv, Worksheet" });
    second.focus();
    fireEvent.keyDown(second, { key: "Delete" });

    expect(useApp.getState().datasets.map((dataset) => dataset.id)).toEqual(["a"]);
  });

  it("shows true pending dimensions and an on-demand placeholder", () => {
    useApp.setState({
      workbooks: [{ id: "w1", name: "Run" }],
      datasets: [{
        ...worksheet("lazy", "w1"),
        data: { time: [], values: [], labels: [], units: [], metadata: {} },
        pending: { kind: "path", path: "/run.opj", bookId: "Book2", rows: 5000, cols: 7 },
      }],
      librarySelection: { kind: "workbook", id: "w1" },
    });
    render(<LibraryWorkspace onClose={vi.fn()} />);

    expect(screen.getByText("Data loads when opened")).toBeInTheDocument();
    expect(screen.getByText("On demand")).toBeInTheDocument();
    expect(screen.getByText(/Worksheet · 5,000 × 7/)).toBeInTheDocument();
  });

  it("formats preview values with the shared scientific formatter", () => {
    const data = worksheet("wide", "w1");
    data.data.values[0][0] = 1e8;
    useApp.setState({
      workbooks: [{ id: "w1", name: "Run" }],
      datasets: [data],
      librarySelection: { kind: "workbook", id: "w1" },
    });
    render(<LibraryWorkspace onClose={vi.fn()} />);

    expect(screen.getByText("1.00000e+8")).toBeInTheDocument();
  });

  it("focus lands on the nearest surviving tile after the focused tile is deleted (review round)", () => {
    useApp.setState({
      workbooks: [{ id: "w1", name: "Run" }],
      datasets: [worksheet("a", "w1"), worksheet("b", "w1")],
      librarySelection: { kind: "workbook", id: "w1" },
      trash: [],
      history: [],
    });
    render(<LibraryWorkspace onClose={vi.fn()} />);
    const second = screen.getByRole("listitem", { name: "b.csv, Worksheet" });
    second.focus();
    fireEvent.keyDown(second, { key: "Delete" });
    expect(useApp.getState().datasets.map((d) => d.id)).toEqual(["a"]);
    // The roving contract survives the removal: same position, next tile —
    // never an orphaned <body> focus feeding the global dataset navigator.
    expect(document.activeElement).toBe(screen.getByRole("listitem", { name: "a.csv, Worksheet" }));
  });

  it("Escape while editing (input/textarea/select/contenteditable) never closes the project", async () => {
    const onClose = vi.fn();
    useApp.setState({
      workbooks: [{ id: "w1", name: "Run" }],
      datasets: [worksheet("a", "w1")],
    });
    render(
      <>
        <LibraryWorkspace onClose={onClose} />
        <select data-testid="probe-select"><option>x</option></select>
        <input data-testid="probe-input" />
      </>,
    );
    for (const id of ["probe-select", "probe-input"]) {
      const field = screen.getByTestId(id);
      field.focus();
      await pressEscape(field);
    }
    expect(onClose).not.toHaveBeenCalled();
  });

  it("lets the command palette and context menu own Escape", async () => {
    const onClose = vi.fn();
    useApp.setState({ cmdkOpen: true });
    const { rerender } = render(<LibraryWorkspace onClose={onClose} />);

    await pressEscape(document);
    expect(onClose).not.toHaveBeenCalled();

    useApp.setState({ cmdkOpen: false });
    rerender(
      <>
        <LibraryWorkspace onClose={onClose} />
        <ContextMenu x={0} y={0} items={[{ label: "Open", run: vi.fn() }]} onClose={vi.fn()} />
      </>,
    );
    await pressEscape(document);
    expect(onClose).not.toHaveBeenCalled();
  });

  it("right-clicks a worksheet into the canonical dataset action menu", () => {
    const onClose = vi.fn();
    useApp.setState({
      workbooks: [{ id: "w1", name: "Run" }],
      datasets: [worksheet("a", "w1")],
      librarySelection: { kind: "workbook", id: "w1" },
    });
    render(<LibraryWorkspace onClose={onClose} />);

    fireEvent.contextMenu(screen.getByRole("listitem", { name: "a.csv, Worksheet" }), {
      clientX: 20,
      clientY: 30,
    });

    expect(screen.getByRole("menuitem", { name: "Plot" })).toBeInTheDocument();
    expect(screen.getByRole("menuitem", { name: "Duplicate" })).toBeInTheDocument();
    expect(screen.getByRole("menuitem", { name: "Rename…" })).toBeInTheDocument();
    expect(screen.getByRole("menuitem", { name: "Delete" })).toBeInTheDocument();
    fireEvent.click(screen.getByRole("menuitem", { name: "Plot" }));
    expect(useApp.getState().activeId).toBe("a");
    expect(onClose).toHaveBeenCalledOnce();
  });

  it("right-click on a tile INSIDE the multi-selection preserves it and offers the bulk actions", () => {
    useApp.setState({
      workbooks: [{ id: "w1", name: "Run" }],
      datasets: [worksheet("a", "w1"), worksheet("b", "w1")],
      librarySelection: { kind: "workbook", id: "w1" },
    });
    render(<LibraryWorkspace onClose={vi.fn()} />);
    act(() => useApp.getState().selectIds(["a", "b"]));

    fireEvent.contextMenu(screen.getByRole("listitem", { name: "a.csv, Worksheet" }), {
      clientX: 20,
      clientY: 30,
    });

    // The tree's selectForMenu contract: a right-click on an ALREADY-selected
    // row keeps the enclosing selection (that's how "Remove N selected" /
    // merge / panel actions stay reachable), matching the tile Delete key.
    expect(useApp.getState().selectedIds).toEqual(["a", "b"]);
    expect(screen.getByRole("menuitem", { name: "Delete 2 items" })).toBeInTheDocument();
    expect(findMenuItem("Overlay with separate Y scales")).toBeInTheDocument();
  });

  it("a multi-selection stage action from a tile menu returns to the Stage (owner decision)", () => {
    const onClose = vi.fn();
    useApp.setState({
      workbooks: [{ id: "w1", name: "Run" }],
      datasets: [worksheet("a", "w1"), worksheet("b", "w1")],
      librarySelection: { kind: "workbook", id: "w1" },
    });
    render(<LibraryWorkspace onClose={onClose} />);
    act(() => useApp.getState().selectIds(["a", "b"]));
    const windowsBefore = useApp.getState().plotWindows.length;

    fireEvent.contextMenu(screen.getByRole("listitem", { name: "a.csv, Worksheet" }), {
      clientX: 20,
      clientY: 30,
    });
    clickMenuItem("Overlay with separate Y scales");

    expect(useApp.getState().plotWindows.length).toBe(windowsBefore + 1);
    expect(onClose).toHaveBeenCalledOnce();
  });

  it("tile 'Plot' keeps plot intent for an Origin-book dataset (no worksheet-tab detour)", () => {
    const onClose = vi.fn();
    const originSheet = worksheet("ob", "w1");
    originSheet.data.metadata = { origin_book: "Book1" };
    useApp.setState({
      workbooks: [{ id: "w1", name: "Run" }],
      datasets: [originSheet],
      librarySelection: { kind: "workbook", id: "w1" },
      stageTab: "plot",
      originBookClickOpens: "worksheet", // the default pref
    });
    render(<LibraryWorkspace onClose={onClose} />);

    fireEvent.contextMenu(screen.getByRole("listitem", { name: "ob.csv, Worksheet" }), {
      clientX: 20,
      clientY: 30,
    });
    fireEvent.click(screen.getByRole("menuitem", { name: "Plot" }));

    // dataset.plot is the UNCONDITIONAL plot-intent action (setActive's
    // documented contract) — the stage-return hook must only close the
    // workspace, never re-route through activateFromLibrary's
    // originBookClickOpens="worksheet" path.
    expect(useApp.getState().activeId).toBe("ob");
    expect(useApp.getState().stageTab).toBe("plot");
    expect(onClose).toHaveBeenCalledOnce();
  });

  it("the folder tile menu states the SUBTREE dataset count, matching the tree's destructive confirm", () => {
    useApp.setState({
      folders: [{ id: "f1", name: "Trip", parentId: null, order: 0 }],
      workbooks: [{ id: "w1", name: "Run", folderId: "f1" }],
      datasets: [
        { ...worksheet("a", "w1"), folderId: "f1" },
        { ...worksheet("b", "w1"), folderId: "f1" },
      ],
    });
    render(<LibraryWorkspace onClose={vi.fn()} />);

    fireEvent.contextMenu(screen.getByRole("listitem", { name: "Trip, Folder" }), {
      clientX: 20,
      clientY: 30,
    });

    // The tree passes subtreeCount (datasets in the whole subtree) — 2 here,
    // not the 1 direct hierarchy child (the workbook). A wrong count on a
    // delete confirm is a destructive-action honesty bug.
    expect(screen.getByRole("menuitem", { name: "Delete folder and 2 datasets" })).toBeInTheDocument();
    expect(screen.getByRole("menuitem", { name: "Select all in folder (2)" })).toBeInTheDocument();
  });

  it("opens the same workbook menu from the keyboard and Browse enters it", () => {
    useApp.setState({
      workbooks: [{ id: "w1", name: "Run" }],
      datasets: [worksheet("a", "w1")],
    });
    render(<LibraryWorkspace onClose={vi.fn()} />);
    const workbook = screen.getByRole("listitem", { name: "Run, Workbook" });
    workbook.focus();

    fireEvent.keyDown(workbook, { key: "F10", shiftKey: true });
    const browse = findMenuItem("Browse"); // in "More ways to open"
    expect(browse).not.toHaveAttribute("aria-disabled", "true");
    fireEvent.click(browse);

    expect(screen.getByRole("list", { name: "Run items" })).toBeInTheDocument();
    expect(screen.getByRole("listitem", { name: "a.csv, Worksheet" })).toBeInTheDocument();
  });
});

// ── The Escape ladder: a workshop on top of Tiles (P3.3 round 3) ─────────
// THE REGRESSION this closes (review findings 1+2, reproduced in real
// Chromium on the round-2 tree): this workspace's Escape listener
// `preventDefault()`ed unconditionally, so with Tiles open and a workshop
// focused, Escape closed the WORKSPACE and left the panel open — and the
// second Escape did nothing at all, because closing Tiles pulled focus out of
// the panel onto a Library row. The workshop's only keyboard dismissal was
// dead exactly where it mattered. No test in the suite paired the two.
//
// The invariant now: the INNERMOST open surface claims Escape, and the next
// Escape goes to the one below it.
describe("LibraryWorkspace + workshop Escape ladder (P3.3 round 3)", () => {
  function TilesWithWorkshop({ closeTiles }: { closeTiles: () => void }) {
    const [panelOpen, setPanelOpen] = useState(true);
    return (
      <>
        <LibraryWorkspace onClose={closeTiles} />
        {panelOpen && (
          <ToolWindow id="ladder-peaks" title="Find peaks" onClose={() => setPanelOpen(false)}>
            <button type="button">Run</button>
          </ToolWindow>
        )}
      </>
    );
  }

  it("Escape closes the WORKSHOP and leaves Tiles open; the next Escape closes Tiles", async () => {
    const closeTiles = vi.fn();
    useApp.setState({
      workbooks: [{ id: "w1", name: "Run" }],
      datasets: [worksheet("a", "w1")],
    });
    const { container } = render(<TilesWithWorkshop closeTiles={closeTiles} />);

    const frame = container.querySelector(".qzk-win");
    expect(frame).not.toBeNull();
    expect(frame).toHaveFocus(); // the panel took focus on open

    await pressEscape(frame!);
    expect(container.querySelector(".qzk-win")).toBeNull(); // the workshop went…
    expect(closeTiles).not.toHaveBeenCalled(); // …and the workspace stayed
    expect(screen.getByLabelText("Library browser")).toBeInTheDocument();

    await pressEscape(document.activeElement ?? document);
    expect(closeTiles).toHaveBeenCalledOnce(); // now the workspace
  });

  it("Escape from a Library row closes Tiles even with a workshop open elsewhere", async () => {
    // The window layer declines when focus is not inside its own frame, so the
    // walk falls through instead of swallowing the key.
    const closeTiles = vi.fn();
    useApp.setState({
      workbooks: [{ id: "w1", name: "Run" }],
      datasets: [worksheet("a", "w1")],
    });
    const { container } = render(<TilesWithWorkshop closeTiles={closeTiles} />);

    await pressEscape(screen.getByLabelText("Library browser"));

    expect(closeTiles).toHaveBeenCalledOnce();
    expect(container.querySelector(".qzk-win")).not.toBeNull(); // panel untouched
  });

  it("with Tiles open, Escape dismisses the project and leaves the armed tool armed", async () => {
    // The app-layer fallback (useGlobalShortcuts' revert-to-Pointer) is the
    // LAST rung of the ladder, so an open surface is always dismissed first.
    const closeTiles = vi.fn();
    useApp.setState({
      workbooks: [{ id: "w1", name: "Run" }],
      datasets: [worksheet("a", "w1")],
      plotTool: "zoom",
    });
    renderHook(() => useGlobalShortcuts());
    render(<LibraryWorkspace onClose={closeTiles} />);

    await pressEscape(screen.getByLabelText("Library browser"));

    expect(closeTiles).toHaveBeenCalledOnce();
    expect(useApp.getState().plotTool).toBe("zoom");
  });
});

// ── ROUND 4: the tiers that were still claiming ahead of the walk ────────
// Review of round 3, findings 2+3. Round 3 re-homed only ONE of
// `useGlobalShortcuts`' three Escape tiers; the gesture-cancel and the
// idle-armed-gadget tiers stayed inline and `preventDefault()`ed ahead of
// EVERY registered surface, and the deferred walk then declined. Measured on
// the round-3 tree with Tiles open over a committed `qfitRoi: [1, 2]`:
// Tiles stayed open (0 closes) and the ROI was destroyed — the parent tree
// closed Tiles and kept the ROI. The same shield loss let the Stage's four
// deselect listeners fire ALONGSIDE the workspace close: two actions, one key.
describe("LibraryWorkspace Escape vs the Stage's own tiers (P3.3 round 4)", () => {
  it("closes Tiles and PRESERVES a committed quick-fit ROI (finding 2)", async () => {
    const closeTiles = vi.fn();
    useApp.setState({
      workbooks: [{ id: "w1", name: "Run" }],
      datasets: [worksheet("a", "w1")],
      plotTool: "qfit",
      qfitRoi: [1, 2],
    });
    renderHook(() => useGlobalShortcuts());
    render(<LibraryWorkspace onClose={closeTiles} />);

    await pressEscape(screen.getByLabelText("Library browser"));

    expect(closeTiles).toHaveBeenCalledOnce();
    expect(useApp.getState().qfitRoi).toEqual([1, 2]); // the ROI survives
    // …and the ROI is what the NEXT Escape clears, once Tiles is gone.
    expect(useApp.getState().plotTool).toBe("qfit");
  });

  it("one Escape performs ONE action: the Stage deselect does not fire with it", async () => {
    // The `stopPropagation()` that round 3 deleted carried this promise in a
    // comment ("This workspace owns the keystroke"). It is the ladder's job
    // now: a Stage selection is a `selection`-layer surface, BELOW the
    // workspace, so it waits its turn instead of firing alongside.
    const closeTiles = vi.fn();
    useApp.setState({
      workbooks: [{ id: "w1", name: "Run" }],
      datasets: [worksheet("a", "w1")],
      selectedShapeId: "s1",
      plotTool: "pointer",
    });
    renderHook(() => useShapeEdit("pointer"));
    // A host that really unmounts the workspace, so the second Escape has
    // somewhere to fall through TO — a bare `vi.fn()` would keep Tiles
    // registered and claim it again.
    function TilesHost() {
      const [open, setOpen] = useState(true);
      return open ? (
        <LibraryWorkspace
          onClose={() => {
            closeTiles();
            setOpen(false);
          }}
        />
      ) : null;
    }
    render(<TilesHost />);

    await pressEscape(screen.getByLabelText("Library browser"));
    expect(closeTiles).toHaveBeenCalledOnce();
    expect(useApp.getState().selectedShapeId).toBe("s1"); // NOT also deselected

    // The second Escape is the one that clears the selection.
    await pressEscape(document.activeElement ?? document);
    expect(useApp.getState().selectedShapeId).toBeNull();
  });
});
