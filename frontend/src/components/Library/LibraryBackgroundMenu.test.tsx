// UX menus audit N9: right-click on empty Library space opens New folder / Import.

import { fireEvent, render, screen } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";

import { useApp } from "../../store/useApp";
import { useLibraryBackgroundMenu } from "./useLibraryBackgroundMenu";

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
