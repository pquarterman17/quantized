// Pass 23 W1: an Origin graph window of several layers (a spatial page) lost its panels when another window took focus,
// came back as the per-channel stack of its first sheet, and double-clicking its figure opened a second window. The page
// is the one arrangement no durable binding rebuilds, so each window now keeps its own (lib/windowArrangement.ts), put
// back at the one place focus changes hands. Driven through the real store: apply, focus switches, a Library open.

import { beforeAll, beforeEach, describe, expect, it, vi } from "vitest";

import { openOriginFigure } from "../components/Library/libraryOpen";
import { spatialPanelsOf } from "../lib/composition";
import { multiPanelShowing } from "../components/Stage/useEffectiveComposition";
import { plotWindowView } from "./windowDocuments";
import type { Dataset, DataStruct } from "../lib/types";
import { loadOriginApplyLibs } from "./originApplyLibs";
import { useApp } from "./useApp";
import { pageOpened } from "../test/pageOpened";

vi.mock("../components/overlays/ConfirmDialog", () => ({ askConfirm: vi.fn() }));

beforeAll(async () => {
  await loadOriginApplyLibs();
});

const book = (name: string): DataStruct => ({
  time: [1, 2, 3],
  values: [[10, 1, 1000], [20, 1, 2000], [30, 2, 3000]],
  labels: ["ch0", "ch1", "ch2"],
  units: ["", "", ""],
  metadata: { origin_book: name, x_column_name: "A", origin_column_names: ["B", "C", "D"] },
});
const layer = (id: string, n: number, datasetId: string, bookName: string) => ({
  id, stem: "SI", datasetId, siblingIds: ["p1", "p2"],
  figure: {
    name: "Graph6", layer: n, x_from: 0, x_to: 10, x_log: false, y_from: 0, y_to: 100 * n, y_log: false,
    n_curves: 1, annotations: [] as string[], curves: [{ book: bookName, x: "A", y: "B" }], frame: null,
  },
});
const app = () => useApp.getState();
const ds = (id: string, name: string): Dataset => ({ id, name, data: book(name) });
/** A plain CSV sheet (not an Origin book, so a Library click PLOTS it rather than opening its worksheet). */
const csv = (id: string): Dataset => ({ id, name: `${id}.csv`, data: { ...book(id), metadata: {} } });

/** The page window, and a second plain window beside it, focus on the page. */
function seed(): { page: string; other: string } {
  useApp.setState(useApp.getInitialState(), true);
  useApp.setState({
    datasets: [ds("p1", "Book1"), ds("p2", "Book2"), csv("o1"), csv("o2")],
    originFigures: [layer("fig-1", 1, "p1", "Book1"), layer("fig-2", 2, "p2", "Book2")],
  });
  const page = app().focusedWindowId!;
  app().applyOriginFigure("fig-1");
  const other = app().createWindow("o1");
  return { page, other };
}

describe("a window keeps its own page (pass 23 W1)", () => {
  beforeEach(() => void seed());

  it("the page is applied to the focused window and kept by it", () => {
    const page = app().focusedWindowId!;
    expect(spatialPanelsOf(app().composition)).toHaveLength(2);
    expect(app().windowArrangements[page]?.figureId).toBe("fig-1");
  });

  it("focusing another window and back restores the SAME page, not the stack of the first sheet", () => {
    const page = app().focusedWindowId!;
    const placed = app().composition;
    const other = app().createWindow("o1");
    app().focusWindow(other);
    expect(app().composition).toBeNull(); // the plain window draws no page
    expect(app().windowArrangements[page]?.composition).toBe(placed); // and the page window still holds its own
    app().focusWindow(page);
    expect(app().composition).toBe(placed);
    expect(app().stackMode).toBe(true);
    expect(app().focusedWindowId).toBe(page);
  });

  it("the page window's saved view reads stackMode true after a focus switch: the flag its background draw needs (pass 24 C1)", () => {
    const page = app().focusedWindowId!;
    const other = app().createWindow("o1");
    app().focusWindow(other);
    const saved = (id: string) => plotWindowView(app().plotWindows.find((w) => w.id === id)!);
    // `multiPanelShowing` (the one gate BackgroundPlotWindow and PlotStage share) mounts a page only with stackMode on, so
    // the page window's own view keeps it true; clearing it would draw the per-channel stack of its first sheet instead.
    expect(saved(page).stackMode).toBe(true);
    expect(saved(other).stackMode).toBe(false);
    expect(multiPanelShowing(app().windowArrangements[page]!.composition, saved(page).stackMode, 1)).toBe(true);
    expect(multiPanelShowing(null, saved(other).stackMode, 3)).toBe(false);
  });

  it("a window in the background is not given the focused window's page, and the plain window never gains one", () => {
    const page = app().focusedWindowId!;
    const other = app().createWindow("o1");
    app().focusWindow(other);
    app().focusWindow(page);
    app().focusWindow(other);
    expect(app().composition).toBeNull();
    expect(app().windowArrangements[other]).toBeUndefined();
  });

  it("a Library click on another sheet leaves the page window alone (the sheet goes to another window)", () => {
    const page = app().focusedWindowId!;
    const placed = app().composition;
    app().activateFromLibrary("o2"); // no window shows it: the page window is protected, so a new one opens
    expect(app().focusedWindowId).not.toBe(page);
    expect(app().plotWindows.find((w) => w.id === page)?.datasetId).toBe("p1");
    app().focusWindow(page);
    expect(app().composition).toBe(placed);
    expect(app().plotWindows.find((w) => w.id === page)?.datasetId).toBe("p1");
  });

  it("a window explicitly rebound to another sheet no longer shows the page when it is refocused", () => {
    const page = app().focusedWindowId!;
    app().rebindWindow(page, "o1");
    const other = app().createWindow("o1");
    app().focusWindow(other);
    app().focusWindow(page);
    expect(app().composition).toBeNull();
    expect(app().windowArrangements[page]).toBeUndefined();
  });

  it("closing the page window drops its entry", () => {
    const page = app().focusedWindowId!;
    const other = app().createWindow("o1");
    app().focusWindow(other);
    expect(app().windowArrangements[page]).toBeDefined();
    app().closeWindow(page);
    app().focusWindow(app().plotWindows[0].id);
    expect(app().windowArrangements[page]).toBeUndefined();
  });
});

describe("re-opening an open figure from the Library (pass 23 W1)", () => {
  it("focuses the window already showing it instead of opening a second one", () => {
    const { page, other } = seed();
    app().focusWindow(other);
    const count = app().plotWindows.length;
    const placed = app().windowArrangements[page]!.composition;
    openOriginFigure("fig-1");
    expect(app().plotWindows.length).toBe(count);
    expect(app().focusedWindowId).toBe(page);
    expect(app().composition).toBe(placed);
  });

  it("finds the page from the figure's other layer too, and restores a minimized window", () => {
    const { page, other } = seed();
    app().focusWindow(other);
    app().minimizeWindow(page);
    openOriginFigure("fig-2");
    expect(app().focusedWindowId).toBe(page);
    expect(app().plotWindows.find((w) => w.id === page)?.winState).not.toBe("minimized");
    expect(spatialPanelsOf(app().composition)).toHaveLength(2);
  });

  it("does not focus a window rebound to another sheet since its page was kept: the figure is applied", async () => {
    const { page, other } = seed();
    app().focusWindow(other);
    app().rebindWindow(page, "o2"); // the page window is in the background and now shows o2
    openOriginFigure("fig-1");
    await pageOpened();
    const shown = app().plotWindows.find((w) => w.id === app().focusedWindowId)!;
    expect(shown.datasetId).not.toBe("o2");
    expect(spatialPanelsOf(app().composition)).toHaveLength(2);
  });

  it("opens the figure normally when no window shows it", async () => {
    seed();
    useApp.setState({ windowArrangements: {} });
    const count = app().plotWindows.length;
    app().focusWindow(app().plotWindows[1].id);
    openOriginFigure("fig-1");
    await pageOpened();
    expect(app().plotWindows.length).toBeGreaterThanOrEqual(count); // the existing new-window rule decides
    expect(spatialPanelsOf(app().composition)).toHaveLength(2);
  });
});
