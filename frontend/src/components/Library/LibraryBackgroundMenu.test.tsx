// UX menus audit N9: right-click on empty Library space opens New folder / Import.

import { fireEvent, render, screen } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";

import { buildLibraryHierarchy } from "../../lib/libraryHierarchy";
import type { Dataset } from "../../lib/types";
import { useApp } from "../../store/useApp";
import { useLibraryBackgroundMenu, type ShownItems } from "./useLibraryBackgroundMenu";

function Host({ onNewFolder, onImport }: { onNewFolder: () => void; onImport: () => void }) {
  const m = useLibraryBackgroundMenu(onNewFolder, onImport);
  return (
    <aside onContextMenu={m.onContextMenu}>
      {m.node}
      <div data-testid="empty">empty space</div>
      <div data-testid="row" onContextMenu={(e) => e.preventDefault()}>a row with its own menu</div>
      <input aria-label="search" />
    </aside>
  );
}

describe("Library background menu", () => {
  it("opens on empty space and runs its items", async () => {
    const onNewFolder = vi.fn();
    render(<Host onNewFolder={onNewFolder} onImport={vi.fn()} />);
    expect(fireEvent.contextMenu(screen.getByTestId("empty"))).toBe(false);
    fireEvent.click(await screen.findByRole("menuitem", { name: "New folder" }));
    expect(onNewFolder).toHaveBeenCalledTimes(1);
    expect(screen.queryByRole("menuitem", { name: "Import data…" })).toBeNull(); // closed after a pick
  });

  it("lists the Library's own commands, with the tree's folding when it has one", async () => {
    useApp.setState({ datasets: [], selectedIds: [], trashOpen: false } as Partial<ReturnType<typeof useApp.getState>>);
    render(<Host onNewFolder={vi.fn()} onImport={vi.fn()} />);
    fireEvent.contextMenu(screen.getByTestId("empty"));
    await screen.findByRole("menuitem", { name: "New folder" });
    const rows = screen.getAllByRole("menuitem").map((e) => e.querySelector(".qzk-ctx-label")?.textContent);
    expect(rows).toEqual(["Import data…", "Paste data", "New folder", "New workbook", "New note", "Select all", "Trash…", "Help with the Library…"]);
    expect(screen.getByRole("menuitem", { name: "Select all" })).toHaveAttribute("aria-disabled", "true");
    fireEvent.click(screen.getByRole("menuitem", { name: "Trash…" }));
    expect(useApp.getState().trashOpen).toBe(true);
  });

  it("Expand all / Collapse all run the tree's own folding, and say why they cannot", async () => {
    const folding = { canExpand: true, canCollapse: false, expandAll: vi.fn(), collapseAll: vi.fn() };
    function Folding() {
      const m = useLibraryBackgroundMenu(vi.fn(), vi.fn(), folding);
      return <aside onContextMenu={m.onContextMenu}>{m.node}<div data-testid="empty">empty</div></aside>;
    }
    render(<Folding />);
    fireEvent.contextMenu(screen.getByTestId("empty"));
    expect(await screen.findByRole("menuitem", { name: "Collapse all" })).toHaveAttribute("aria-disabled", "true");
    fireEvent.click(screen.getByRole("menuitem", { name: "Expand all" }));
    expect(folding.expandAll).toHaveBeenCalledOnce();
  });

  it("yields to a row's own menu and to the search field", () => {
    render(<Host onNewFolder={vi.fn()} onImport={vi.fn()} />);
    fireEvent.contextMenu(screen.getByTestId("row"));
    expect(screen.queryByRole("menuitem", { name: "New folder" })).toBeNull();
    expect(fireEvent.contextMenu(screen.getByLabelText("search"))).toBe(true);
  });

  it("offers Show hidden data only when a data-only book exists, and toggles it", async () => {
    const meta = { origin_data_only: true };
    const hidden = { id: "h", name: "h", workbookId: "w", data: { time: [0], values: [[1]], labels: ["D"], units: [""], metadata: meta } };
    useApp.setState({ workbooks: [{ id: "w", name: "Book1A" }], datasets: [hidden] } as Partial<ReturnType<typeof useApp.getState>>);
    useApp.setState({ showHiddenData: false });
    render(<Host onNewFolder={vi.fn()} onImport={vi.fn()} />);
    fireEvent.contextMenu(screen.getByTestId("empty"));
    fireEvent.click(await screen.findByRole("menuitemcheckbox", { name: /Show hidden data \(1\)/ }));
    expect(useApp.getState().showHiddenData).toBe(true);
    useApp.setState({ workbooks: [], datasets: [] } as Partial<ReturnType<typeof useApp.getState>>);
    useApp.setState({ showHiddenData: false });
    fireEvent.contextMenu(screen.getByTestId("empty"));
    await screen.findByRole("menuitem", { name: "New folder" });
    expect(screen.queryByRole("menuitemcheckbox", { name: /Show hidden data/ })).toBeNull();
  });
});

describe("Select all", () => {
  const ds = (id: string, name: string) => ({ id, name, data: { time: [0], values: [[1]], labels: ["A"], units: [""], metadata: {} } });
  const datasets = [ds("a", "ramp.csv"), ds("b", "peaks.csv"), ds("c", "peaks 2.csv")] as never as Dataset[];
  const hierarchy = buildLibraryHierarchy({ folders: [], workbooks: [], datasets });
  const pick = async (shown: ShownItems) => {
    useApp.setState({ datasets, selectedIds: [] });
    function Filtered() {
      const m = useLibraryBackgroundMenu(vi.fn(), vi.fn(), undefined, shown);
      return <aside onContextMenu={m.onContextMenu}>{m.node}<div data-testid="empty">empty</div></aside>;
    }
    render(<Filtered />);
    fireEvent.contextMenu(screen.getByTestId("empty"));
    fireEvent.click(await screen.findByRole("menuitem", { name: "Select all" }));
    return useApp.getState().selectedIds;
  };

  it("takes only the datasets the filter box leaves in the list", async () => {
    expect(await pick({ hierarchy, query: "peaks" })).toEqual(["b", "c"]);
  });

  it("takes only the datasets of the focused or type-filtered project", async () => {
    expect(await pick({ hierarchy: buildLibraryHierarchy({ folders: [], workbooks: [], datasets: datasets.slice(0, 2) }), query: "" })).toEqual(["a", "b"]);
  });
});
