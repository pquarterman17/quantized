// One Details row and one Tile per Origin PAGE (lib/libraryPagesViews.ts), through the real LibraryDetails and
// LibraryWorkspace: counts, the page's own preview, the caret and keyboard, a search that matches a layer,
// selection across views, and sorting with an expanded page.

import userEvent from "@testing-library/user-event";
import { act, fireEvent, render, screen } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";

import LibraryDetails from "./LibraryDetails";
import LibraryWorkspace from "./LibraryWorkspace";
import { useLibraryHierarchyModel } from "./useLibraryHierarchyRows";
import { defaultVisibleDetailsColumnKeys } from "../../lib/libraryDetailsColumns";
import type { OriginFigureEntry } from "../../lib/originFigures";
import type { Dataset } from "../../lib/types";
import { useApp } from "../../store/useApp";
import { pageOpened } from "../../test/pageOpened";
import { saveLibraryBrowserLayout } from "../../lib/libraryViewPrefs";

vi.mock("../overlays/ConfirmDialog", () => ({ askConfirm: vi.fn() }));
vi.mock("../overlays/ParamDialog", () => ({ askParams: vi.fn() }));

const ds: Dataset = { id: "dA", name: "BookA:S", workbookId: "wA", data: { time: [0, 1], values: [[1], [2]], labels: ["y"], units: [""], metadata: { origin_book: "BookA" } } };
const PNG = { format: "png", mime: "image/png", width: 8, height: 6, sha256: "a".repeat(64), data: "AAAA", confidence: "exact_page" } as const;
const layer = (id: string, name: string, n: number, note?: string, saved = false): OriginFigureEntry => ({
  id, stem: "proj", datasetId: "dA", siblingIds: ["dA"],
  figure: {
    name, layer: n, x_from: 0, x_to: 1, x_log: false, y_from: 0, y_to: 1, y_log: false, n_curves: 1,
    annotations: note ? [note] : [], curves: [{ book: "BookA", x: "A", y: "B" }],
    ...(saved ? { saved_preview: PNG } : {}),
  } as OriginFigureEntry["figure"],
});
const page4 = [layer("p4a", "Graph4", 1, "first note", true), layer("p4b", "Graph4", 2, "zebra"), layer("p4c", "Graph4", 3, "third")];
const apply = vi.fn();

function seed(figures: OriginFigureEntry[], extra: object = {}) {
  useApp.setState({
    folders: [], workbooks: [{ id: "wA", name: "BookA", originBook: "BookA" }], datasets: [ds],
    originFigures: figures, editableFigures: [], figureDocs: [], pages: [], reports: [],
    expandedWorkbookIds: ["wA"], expandedOriginGroupIds: [], librarySelection: null, workbookLastChild: {},
    activeId: null, selectedIds: [], trash: [], history: [], applyOriginFigure: apply,
    visibleDetailsColumns: defaultVisibleDetailsColumnKeys(), ...extra,
  });
}
beforeEach(() => apply.mockReset());

function Details({ query }: { query?: string }) {
  const { hierarchy } = useLibraryHierarchyModel();
  return <LibraryDetails hierarchy={hierarchy} searchQuery={query} />;
}
const figRows = () => document.querySelectorAll("tr[data-lib-row^='origin-figure:']");
const items = () => screen.getByText(/ items$| matches$/).textContent;

describe("Details: one row per page", () => {
  it("a page is one row with its layer count; the header counts pages", () => {
    seed([...page4, layer("g1", "Graph1", 1, "Si")]);
    render(<Details />);
    expect(figRows()).toHaveLength(2);
    expect(screen.getAllByText(/3 layers/).length).toBeGreaterThan(0);
    expect(items()).toBe("4 items");
  });

  it("the caret lists the layer rows under the page; header total unchanged; Left/Right do the same", async () => {
    seed(page4);
    render(<Details />);
    const before = items();
    await userEvent.click(screen.getByRole("button", { name: "Expand Graph4 layers" }));
    expect(figRows()).toHaveLength(4);
    expect(items()).toBe(before);
    expect(screen.getByRole("button", { name: "Collapse Graph4 layers" })).toHaveAttribute("aria-expanded", "true");
    const header = document.querySelector("tr[data-lib-row='origin-figure:page:p4a']") as HTMLElement;
    header.focus();
    fireEvent.keyDown(header, { key: "ArrowLeft" });
    expect(figRows()).toHaveLength(1);
    fireEvent.keyDown(header, { key: "ArrowRight" });
    expect(figRows()).toHaveLength(4);
  });

  it("double-click opens the page through layer 1; the page row carries layer 1's key", async () => {
    seed(page4);
    render(<Details />);
    const row = document.querySelector("tr[data-lib-row='origin-figure:page:p4a']") as HTMLElement;
    expect(row).toHaveAttribute("data-lib-lead", "origin-figure:p4a");
    expect(row).toHaveAttribute("data-lib-wb", "origin-figure:p4a");
    await userEvent.dblClick(row);
    await pageOpened();
    expect(apply.mock.calls[0][0]).toBe("p4a");
  });

  it("a search that matches a layer finds its page and lists the layer that matched", () => {
    seed(page4);
    render(<Details query="zebra" />);
    expect(figRows()).toHaveLength(2);
    expect(document.querySelector("tr[data-lib-row='origin-figure:page:p4a']")).toBeInTheDocument();
    expect(document.querySelector("tr[data-lib-row='origin-figure:p4b']")).toBeInTheDocument();
    expect(document.querySelector("tr[data-lib-row='origin-figure:p4c']")).toBeNull();
    expect(items()).toBe("1 matches");
    expect(screen.getByText(/1 match$/)).toBeInTheDocument();
  });

  it("a search for the window name finds the page", () => {
    seed(page4);
    render(<Details query="graph4" />);
    expect(document.querySelector("tr[data-lib-row='origin-figure:page:p4a']")).toBeInTheDocument();
  });

  it("selecting a hidden layer opens its page; an expanded page row is not also highlighted", () => {
    seed(page4);
    render(<Details />);
    act(() => useApp.setState({ librarySelection: { kind: "origin-figure", id: "p4b" } }));
    expect(document.querySelector("tr[data-lib-row='origin-figure:p4b']")).toHaveAttribute("aria-selected", "true");
    expect(document.querySelector("tr[data-lib-row='origin-figure:page:p4a']")).toHaveAttribute("aria-selected", "false");
  });

  it("collapsed, layer 1 selected highlights the page row", () => {
    seed(page4, { librarySelection: { kind: "origin-figure", id: "p4a" } });
    render(<Details />);
    expect(document.querySelector("tr[data-lib-row='origin-figure:page:p4a']")).toHaveAttribute("aria-selected", "true");
  });

  it("an expanded page keeps its layers under it when sorted", async () => {
    seed([...page4, layer("g1", "Graph1", 1, "Si")], { expandedOriginGroupIds: ["page-p4a"] });
    render(<Details />);
    await userEvent.click(screen.getByRole("button", { name: /Name/ }));
    await userEvent.click(screen.getByRole("button", { name: /Name/ }));
    const keys = [...figRows()].map((e) => e.getAttribute("data-lib-row"));
    const at = keys.indexOf("origin-figure:page:p4a");
    expect(keys.slice(at, at + 4)).toEqual(["origin-figure:page:p4a", "origin-figure:p4a", "origin-figure:p4b", "origin-figure:p4c"]);
  });
});

describe("Tiles: one tile per page", () => {
  beforeEach(() => saveLibraryBrowserLayout("tiles"));

  it("a page is one tile with its layer count, named for the window, previewed by Origin's saved picture", () => {
    seed([...page4, layer("g1", "Graph1", 1, "Si")], { librarySelection: { kind: "workbook", id: "wA" } });
    render(<LibraryWorkspace onClose={vi.fn()} />);
    const tiles = [...document.querySelectorAll("[data-library-tile^='origin-figure:']")];
    expect(tiles.map((t) => t.getAttribute("data-library-tile"))).toEqual(["origin-figure:p4a", "origin-figure:g1"]);
    expect(screen.getByLabelText("Graph4, Origin figure")).toHaveTextContent("3 layers");
    expect(screen.getByAltText("Saved Origin preview of Graph4").getAttribute("src")).toBe("data:image/png;base64,AAAA");
  });

  it("opening the tile opens the page; a layer selected elsewhere highlights the page's tile", async () => {
    seed(page4, { librarySelection: { kind: "origin-figure", id: "p4c" } });
    render(<LibraryWorkspace onClose={vi.fn()} />);
    expect(screen.getByLabelText("Graph4, Origin figure")).toHaveClass("selected");
    await userEvent.dblClick(screen.getByLabelText("Graph4, Origin figure"));
    await pageOpened();
    expect(apply.mock.calls[0][0]).toBe("p4a");
  });
});
