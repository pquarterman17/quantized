// One Library Tree row per Origin PAGE (lib/libraryPages.ts), through the real LibraryTree: the row's name and
// layer count, the caret and keyboard, double-click, "figures: N", selection reveal, and the cases that must
// stay separate rows. The layers' own rows must be today's rows once the page is expanded.

import userEvent from "@testing-library/user-event";
import { act, fireEvent, render, screen } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";

import LibraryTree from "./LibraryTree";
import { useLibraryHierarchyRows } from "./useLibraryHierarchyRows";
import type { OriginFigureEntry } from "../../lib/originFigures";
import type { Dataset } from "../../lib/types";
import { useApp } from "../../store/useApp";
import { pageOpened } from "../../test/pageOpened";

vi.mock("../overlays/ConfirmDialog", () => ({ askConfirm: vi.fn() }));
vi.mock("../overlays/ParamDialog", () => ({ askParams: vi.fn() }));

const sheet = (id: string, workbookId: string, book: string): Dataset => ({
  id, name: `${book}:${id}`, workbookId,
  data: { time: [0, 1], values: [[1], [2]], labels: ["y"], units: [""], metadata: { origin_book: book } },
});
const layer = (id: string, name: string, n: number, datasetId: string | null = "dA", note?: string): OriginFigureEntry => ({
  id, stem: "proj", datasetId, siblingIds: ["dA", "dB"],
  figure: {
    name, layer: n, x_from: 0, x_to: 1, x_log: false, y_from: 0, y_to: 1, y_log: false, n_curves: 1,
    annotations: note ? [note] : [], curves: [{ book: "BookA", x: "A", y: "B" }],
  },
});
const page4 = [layer("p4a", "Graph4", 1, "dA", "first note"), layer("p4b", "Graph4", 2, "dA", "second"), layer("p4c", "Graph4", 3, "dA", "third")];

function Harness() {
  const rows = useLibraryHierarchyRows();
  return <LibraryTree rows={rows} onFilterTag={() => {}} />;
}
const names = () => [...document.querySelectorAll(".qzk-fig-name")].map((e) => e.textContent);
const apply = vi.fn();
/** No new window asked for; the apply itself opens one if the page there holds what only the user can have made. */
const IN_PLACE = { keepOwn: true };

function seed(figures: OriginFigureEntry[], extra: object = {}) {
  useApp.setState({
    folders: [{ id: "f1", name: "Project", parentId: null, order: 0 }],
    workbooks: [
      { id: "wA", name: "BookA", folderId: "f1", originBook: "BookA" },
      { id: "wB", name: "BookB", folderId: "f1", originBook: "BookB" },
    ],
    datasets: [sheet("dA", "wA", "BookA"), sheet("dB", "wB", "BookB")],
    originFigures: figures,
    editableFigures: [], figureDocs: [], pages: [], reports: [],
    expandedFolders: ["f1"], expandedWorkbookIds: ["wA"], expandedOriginGroupIds: [],
    librarySelection: null, workbookLastChild: {}, activeId: null, selectedIds: [],
    applyOriginFigure: apply,
    ...extra,
  });
}
beforeEach(() => apply.mockReset());

describe("one Library row per Origin page", () => {
  it("a multi-layer page is one row named for the window with its layer count; a single layer is unchanged", () => {
    seed([...page4, layer("g1", "Graph1", 1, "dA", "Si (004)")]);
    render(<Harness />);
    expect(names()).toEqual(["Graph4", "Graph1 — Si (004)"]);
    expect(screen.getByText("3 layers")).toBeInTheDocument();
    expect(screen.getByRole("treeitem", { name: "Graph4" })).toHaveAttribute("aria-expanded", "false");
    expect(screen.getByRole("treeitem", { name: "Graph1 — Si (004)" })).not.toHaveAttribute("aria-expanded");
  });

  it("the caret lists today's layer rows one level deeper, and collapses them again", async () => {
    seed(page4);
    render(<Harness />);
    const header = screen.getByRole("treeitem", { name: "Graph4" });
    await userEvent.click(header.querySelector(".qzk-page-caret")!);
    expect(names()).toEqual(["Graph4", "Graph4 — first note", "Graph4 — second · layer 2", "Graph4 — third · layer 3"]);
    expect(header).toHaveAttribute("aria-expanded", "true");
    const layers = [...document.querySelectorAll("[data-lib-row^='origin-figure:p4']")];
    expect(layers.map((l) => l.getAttribute("aria-level"))).toEqual(["4", "4", "4"]);
    expect(header.getAttribute("aria-level")).toBe("3");
    expect(layers.map((l) => l.getAttribute("aria-setsize"))).toEqual(["3", "3", "3"]);
    // expansion is the session-only group list: no document field is involved
    expect(useApp.getState().expandedOriginGroupIds).toEqual(["page-p4a"]);
    await userEvent.click(header.querySelector(".qzk-page-caret")!);
    expect(names()).toEqual(["Graph4"]);
  });

  it("double-click on the page row opens layer 1; on layer 5-style rows it opens that layer, as before", async () => {
    seed(page4);
    render(<Harness />);
    const header = screen.getByRole("treeitem", { name: "Graph4" });
    await userEvent.dblClick(header.querySelector(".qzk-fig-item")!);
    await pageOpened();
    expect(apply).toHaveBeenLastCalledWith("p4a", IN_PLACE);
    expect(useApp.getState().workbookLastChild.wA).toBe("origin-figure:p4a");
    await userEvent.click(header.querySelector(".qzk-page-caret")!);
    await userEvent.dblClick(screen.getByRole("treeitem", { name: "Graph4 — third · layer 3" }).querySelector(".qzk-fig-item")!);
    await pageOpened();
    expect(apply).toHaveBeenLastCalledWith("p4c", IN_PLACE); // the apply then opens the whole family from it
  });

  it("clicking the page row selects layer 1; Enter opens it; the caret click does not select", async () => {
    seed(page4);
    render(<Harness />);
    const header = screen.getByRole("treeitem", { name: "Graph4" });
    await userEvent.click(header.querySelector(".qzk-page-caret")!);
    expect(useApp.getState().librarySelection).toBeNull();
    await userEvent.click(header.querySelector(".qzk-fig-item")!);
    expect(useApp.getState().librarySelection).toEqual({ kind: "origin-figure", id: "p4a" });
    // expanded: the highlight sits on layer 1's own row, not on both
    expect(screen.getAllByRole("treeitem", { selected: true })).toHaveLength(1);
    await userEvent.click(header.querySelector(".qzk-page-caret")!);
    expect(screen.getByRole("treeitem", { name: "Graph4", selected: true })).toBeInTheDocument();
    header.focus();
    await userEvent.keyboard("{Enter}");
    await pageOpened();
    expect(apply).toHaveBeenLastCalledWith("p4a", IN_PLACE);
    expect(useApp.getState().workbookLastChild.wA).toBe("origin-figure:p4a");
  });

  it("Right opens and Left closes the focused page row; Left on a layer row returns to its page", async () => {
    seed(page4);
    render(<Harness />);
    const header = screen.getByRole("treeitem", { name: "Graph4" });
    header.focus();
    await userEvent.keyboard("{ArrowRight}");
    expect(names()).toHaveLength(4);
    await userEvent.keyboard("{ArrowRight}"); // into the first layer
    expect(document.activeElement).toHaveAttribute("data-lib-row", "origin-figure:p4a");
    await userEvent.keyboard("{ArrowLeft}");
    expect(document.activeElement).toBe(header);
    await userEvent.keyboard("{ArrowLeft}");
    expect(names()).toEqual(["Graph4"]);
  });

  it("figures: N counts pages, and the click shows exactly that many rows", async () => {
    seed([...page4, layer("g1", "Graph1", 1)], { expandedFolders: [], expandedWorkbookIds: [] });
    render(<Harness />);
    const hint = document.querySelector<HTMLButtonElement>(".qzk-figure-hint")!;
    expect(hint).toHaveTextContent("figures: 2"); // 4 layer entries, 2 pages
    await userEvent.click(hint);
    expect(names()).toHaveLength(2);
  });

  it("selecting a layer a collapsed page hides opens the page; a later collapse is left alone", async () => {
    seed(page4);
    render(<Harness />);
    expect(names()).toEqual(["Graph4"]);
    act(() => useApp.getState().setLibrarySelection({ kind: "origin-figure", id: "p4b" }));
    expect(names()).toHaveLength(4);
    expect(screen.getByRole("treeitem", { name: "Graph4 — second · layer 2", selected: true })).toBeInTheDocument();
    await userEvent.click(screen.getByRole("treeitem", { name: "Graph4" }).querySelector(".qzk-page-caret")!);
    expect(names()).toEqual(["Graph4"]); // collapsed by the user; the selection stays, no re-open
  });

  it("a layer wholly off its page is its own row, with the reason, and the page counts the rest", () => {
    const off = layer("p4c", "Graph4", 3, "dA", "third");
    off.figure.off_page = true;
    off.figure.curves = [];
    off.figure.fidelity = { status: "best_effort", recovered: [], omissions: ["off_page_layer"] };
    seed([page4[0], page4[1], off]);
    render(<Harness />);
    expect(names()).toEqual(["Graph4", "Graph4 — third · layer 3"]);
    expect(screen.getByText("2 layers")).toBeInTheDocument();
    const row = document.querySelector("[data-lib-row='origin-figure:p4c']") as HTMLElement;
    expect(row.querySelector(".qzk-fig-item")?.getAttribute("title")).toContain("off the page in Origin");
  });

  it("layers filed under different parents stay separate rows", () => {
    // Two unresolved entries gather in the Unresolved group; layer 1 of Graph4 is bound, so it sits in its book.
    seed([layer("p4a", "Graph4", 1), layer("p4b", "Graph4", 2, null), layer("z1", "Zed", 1, null)]);
    render(<Harness />);
    expect(screen.queryByText(/layers$/)).toBeNull();
  });

  it("the context menu on a page row is layer 1's", () => {
    seed(page4);
    render(<Harness />);
    fireEvent.contextMenu(screen.getByRole("treeitem", { name: "Graph4" }).querySelector(".qzk-fig-item")!);
    expect(useApp.getState().librarySelection).toEqual({ kind: "origin-figure", id: "p4a" });
  });
});
