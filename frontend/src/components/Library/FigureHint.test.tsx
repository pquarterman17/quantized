// "figures: N" on a collapsed project folder / workbook (plan #1295), through the real Library tree. A project import
// lands collapsed with two Origin workbooks; only one holds graph pages. The hint appears on the collapsed rows that
// hide pages, names the count, opens everything on the way to the pages, and goes away once they show.

import userEvent from "@testing-library/user-event";
import { render, screen, within } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";

import LibraryTree from "./LibraryTree";
import { useLibraryHierarchyRows } from "./useLibraryHierarchyRows";
import type { OriginFigureEntry } from "../../lib/originFigures";
import type { Dataset } from "../../lib/types";
import { useApp } from "../../store/useApp";

vi.mock("../overlays/ConfirmDialog", () => ({ askConfirm: vi.fn() }));
vi.mock("../overlays/ParamDialog", () => ({ askParams: vi.fn() }));

const sheet = (id: string, workbookId: string, book: string): Dataset => ({
  id, name: `${book}:${id}`, workbookId,
  data: { time: [0, 1], values: [[1], [2]], labels: ["y"], units: [""], metadata: { origin_book: book } },
});
const page = (id: string, name: string, datasetId: string): OriginFigureEntry => ({
  id, stem: "proj", datasetId, siblingIds: ["dA", "dB"],
  figure: { name, layer: 1, x_from: 0, x_to: 1, x_log: false, y_from: 0, y_to: 1, y_log: false, n_curves: 1, annotations: [], curves: [{ book: "BookA", x: "A", y: "B" }] },
});

function Harness() {
  const rows = useLibraryHierarchyRows();
  return <LibraryTree rows={rows} onFilterTag={() => {}} />;
}
const figureRows = () => document.querySelectorAll(".qzk-fig-name");
const hints = () => [...document.querySelectorAll<HTMLButtonElement>(".qzk-figure-hint")];

beforeEach(() => {
  useApp.setState({
    folders: [{ id: "f1", name: "Project", parentId: null, order: 0 }],
    workbooks: [
      { id: "wA", name: "BookA", folderId: "f1", originBook: "BookA" },
      { id: "wB", name: "BookB", folderId: "f1", originBook: "BookB" },
    ],
    datasets: [sheet("dA", "wA", "BookA"), sheet("dB", "wB", "BookB")],
    originFigures: [page("g1", "Graph1", "dA"), page("g2", "Graph2", "dA")],
    editableFigures: [], figureDocs: [], pages: [], reports: [],
    expandedFolders: [], expandedWorkbookIds: [], expandedOriginGroupIds: [],
    librarySelection: null, workbookLastChild: {}, activeId: null, selectedIds: [],
  });
});

describe("figures hint on a collapsed Library row", () => {
  it("a collapsed project folder counts its pages and one click shows them", async () => {
    render(<Harness />);
    expect(figureRows()).toHaveLength(0);
    const [hint] = hints();
    expect(hints()).toHaveLength(1);
    expect(hint).toHaveTextContent("figures: 2");
    expect(hint).toHaveAccessibleName("Show 2 figures in Project");
    await userEvent.click(hint);
    expect(figureRows()).toHaveLength(2); // the folder AND the workbook holding them opened
    expect(hints()).toHaveLength(0); // BookB holds none, BookA is open: nothing left to hint
    expect(useApp.getState().expandedWorkbookIds).toEqual(["wA"]); // BookB stays shut
  });

  it("a collapsed workbook inside an open folder carries its own hint, and only that one", async () => {
    useApp.setState({ expandedFolders: ["f1"] });
    render(<Harness />);
    const rowA = document.querySelector('[data-lib-row="workbook:wA"]') as HTMLElement;
    const rowB = document.querySelector('[data-lib-row="workbook:wB"]') as HTMLElement;
    expect(within(rowA).getByRole("button", { name: "Show 2 figures in BookA" })).toHaveTextContent("figures: 2");
    expect(within(rowB).queryByText(/figures:/)).toBeNull();
    expect(document.querySelector('[data-lib-row="folder:f1"] .qzk-figure-hint')).toBeNull(); // open folder: no hint
    await userEvent.click(within(rowA).getByRole("button", { name: /Show 2 figures/ }));
    expect(figureRows()).toHaveLength(2);
    expect(within(rowA).queryByText(/figures:/)).toBeNull();
  });

  it("a keyboard user reaches the hint and opens it with Enter, leaving the row unselected and unopened", async () => {
    useApp.setState({ expandedFolders: ["f1"] });
    const open = vi.spyOn(useApp.getState(), "openFromLibrary");
    render(<Harness />);
    const hint = screen.getByRole("button", { name: "Show 2 figures in BookA" });
    expect(hint.tagName).toBe("BUTTON");
    hint.focus();
    await userEvent.keyboard("{Enter}");
    expect(figureRows()).toHaveLength(2);
    expect(useApp.getState().librarySelection).toBeNull(); // the hint is not a row click
    expect(open).not.toHaveBeenCalled();
  });

  it("a figure that sits in the unresolved group is counted and the group opens too", async () => {
    useApp.setState({ originFigures: [{ ...page("g3", "Lost1", "dA"), datasetId: null }, { ...page("g4", "Lost2", "dA"), datasetId: null }] });
    render(<Harness />);
    await userEvent.click(hints()[0]);
    expect(document.querySelector('[data-lib-row^="origin-group:"]')).not.toBeNull(); // the page really sat under a group
    expect(figureRows().length).toBe(2);
  });
});
