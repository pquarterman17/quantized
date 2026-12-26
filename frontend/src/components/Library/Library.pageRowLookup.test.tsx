// A collapsed Origin page's row stands for layer 1 (lib/libraryPages.ts), so every lookup of layer 1's key must
// still find a row: Show in Library, closing the Library browser. The page row carries layer 1's key
// in `data-lib-wb` (the attribute a collapsed workbook's sheet row uses) while collapsed; a layer the page hides is
// revealed by opening the page. Each test goes through the real Library (and LibraryWorkspace for the browser).

import { act, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";

import Library from "./Library";
import LibraryWorkspace from "./LibraryWorkspace";
import type { OriginFigureEntry } from "../../lib/originFigures";
import { LIBRARY_VIEW_PREFS_KEY, saveLibraryBrowserLayout } from "../../lib/libraryViewPrefs";
import { useLibraryBrowser } from "../../store/libraryBrowser";
import type { Dataset } from "../../lib/types";
import { useApp } from "../../store/useApp";
import { pressEscape } from "../../test/pressEscape";

const sheet: Dataset = { id: "dA", name: "BookA:dA", workbookId: "wA", data: { time: [0, 1], values: [[1], [2]], labels: ["y"], units: [""], metadata: { origin_book: "BookA" } } };
const layer = (id: string, n: number): OriginFigureEntry => ({
  id, stem: "proj", datasetId: "dA", siblingIds: ["dA"],
  figure: { name: "Graph4", layer: n, x_from: 0, x_to: 1, x_log: false, y_from: 0, y_to: 1, y_log: false, n_curves: 1, annotations: [] },
});
const PAGE = 'origin-figure:page:p4a';

// App.tsx's wiring: the column is always mounted; the browser takes the stage while open.
function AppLibraryHarness() {
  const browsing = useLibraryBrowser((s) => s.open);
  return (
    <>
      <Library />
      {browsing && <LibraryWorkspace />}
    </>
  );
}

const scrolled: string[] = [];
const frames: number[] = [];
beforeAll(async () => {
  await import("./LibraryTree");
  await import("./LibraryDetails");
});
beforeEach(() => {
  // The focus restore retries for five animation frames; jsdom mounts lazy chunks
  // later than that at 16 ms a frame, so slow the frame down for the retries to span the mount.
  vi.spyOn(window, "requestAnimationFrame").mockImplementation((cb) => {
    const id = window.setTimeout(() => cb(performance.now()), 150) as unknown as number;
    frames.push(id);
    return id;
  });
  scrolled.length = 0;
  localStorage.removeItem(LIBRARY_VIEW_PREFS_KEY);
  useLibraryBrowser.setState({ open: false });
  Element.prototype.scrollIntoView = function (this: Element) { scrolled.push(this.getAttribute("data-lib-row") ?? "?"); };
  useApp.setState({
    folders: [], workbooks: [{ id: "wA", name: "BookA", originBook: "BookA" }], datasets: [sheet],
    originFigures: [layer("p4a", 1), layer("p4b", 2), layer("p4c", 3)],
    editableFigures: [], figureDocs: [], pages: [], reports: [], originFidelity: [], smartFolders: [],
    expandedFolders: [], expandedWorkbookIds: ["wA"], expandedOriginGroupIds: [],
    librarySelection: null, selectedIds: [], activeId: null, revealTarget: null, workbookLastChild: {},
  });
});
afterEach(() => {
  frames.splice(0).forEach((id) => window.clearTimeout(id)); // a slowed frame may outlast the test file
  vi.restoreAllMocks(); delete (Element.prototype as { scrollIntoView?: unknown }).scrollIntoView; });

describe("a collapsed page row is found by layer 1's key", () => {
  it("Show in Library for layer 1 scrolls the page row into view", async () => {
    render(<Library />);
    await screen.findByText("Graph4");
    act(() => useApp.getState().requestReveal("origin-figure:p4a"));
    await waitFor(() => expect(scrolled).toEqual([PAGE]));
    expect(useApp.getState().librarySelection).toEqual({ kind: "origin-figure", id: "p4a" });
  });

  it("Show in Library for a hidden layer opens the page and scrolls to that layer's row", async () => {
    render(<Library />);
    await screen.findByText("Graph4");
    act(() => useApp.getState().requestReveal("origin-figure:p4c"));
    await waitFor(() => expect(scrolled).toEqual(["origin-figure:p4c"]));
    expect(useApp.getState().expandedOriginGroupIds).toEqual(["page-p4a"]);
  });

  it("closing Tiles with layer 1 selected returns focus to the page row", async () => {
    saveLibraryBrowserLayout("tiles");
    useApp.setState({ librarySelection: { kind: "origin-figure", id: "p4a" } });
    render(<AppLibraryHarness />);
    await screen.findByText("Graph4");
    fireEvent.click(screen.getByRole("button", { name: "Library browser" }));
    await pressEscape(await screen.findByRole("region", { name: "Library browser" }));
    await waitFor(() => expect(document.activeElement?.getAttribute("data-lib-row")).toBe(PAGE));
  });
});
