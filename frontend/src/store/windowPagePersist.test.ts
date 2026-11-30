// A reopened workspace keeps each window's Origin page (#1336's leftover). Real store, real save and reopen: two windows with a
// page each, the window view left as the user set it, and the two ways a page cannot come back.

import { beforeAll, beforeEach, describe, expect, it, vi } from "vitest";

import { spatialPanelsOf } from "../lib/composition";
import type { Dataset, DataStruct } from "../lib/types";
import { parseWorkspace, serializeWorkspace } from "../lib/workspace";
import { askConfirm } from "../components/overlays/ConfirmDialog";
import { loadOriginApplyLibs } from "./originApplyLibs";
import { useApp } from "./useApp";

vi.mock("../components/overlays/ConfirmDialog", () => ({ askConfirm: vi.fn() }));

beforeAll(async () => {
  await loadOriginApplyLibs();
  await import("./windowPageRestore"); // the lazy restore chunk: cold, its transform alone outlasts a 1 s wait on a loaded machine
});

const VIEWPORT = { width: 1280, height: 800 };
const book = (name: string): DataStruct => ({
  time: [1, 2, 3],
  values: [[10, 1, 1000], [20, 1, 2000], [30, 2, 3000]],
  labels: ["ch0", "ch1", "ch2"],
  units: ["", "", ""],
  metadata: { origin_book: name, x_column_name: "A", origin_column_names: ["B", "C", "D"] },
});
const layer = (id: string, graph: string, n: number, datasetId: string, bookName: string, siblings: string[]) => ({
  id, stem: "SI", datasetId, siblingIds: siblings,
  figure: {
    name: graph, layer: n, x_from: 0, x_to: 10, x_log: false, y_from: 0, y_to: 100 * n, y_log: false,
    n_curves: 1, annotations: [] as string[], curves: [{ book: bookName, x: "A", y: "B" }], frame: null,
  },
});
const ds = (id: string, name: string): Dataset => ({ id, name, data: book(name) });
const app = () => useApp.getState();

/** Window A shows Graph6 (fig-1/2), window B shows Graph7 (fig-3/4); B is left focused. */
function seed(): { a: string; b: string } {
  useApp.setState(useApp.getInitialState(), true);
  useApp.setState({
    datasets: [ds("p1", "Book1"), ds("p2", "Book2"), ds("p3", "Book3"), ds("p4", "Book4")],
    originFigures: [
      layer("fig-1", "Graph6", 1, "p1", "Book1", ["p1", "p2"]), layer("fig-2", "Graph6", 2, "p2", "Book2", ["p1", "p2"]),
      layer("fig-3", "Graph7", 1, "p3", "Book3", ["p3", "p4"]), layer("fig-4", "Graph7", 2, "p4", "Book4", ["p3", "p4"]),
    ],
  });
  const a = app().focusedWindowId!;
  app().applyOriginFigure("fig-1");
  useApp.setState({ panelFit: "page" }); // the user's own view of window A, which a re-apply would reset
  const b = app().createWindow("p3");
  app().focusWindow(b);
  app().applyOriginFigure("fig-3");
  return { a, b };
}

/** Save, then wipe the store and reopen the file the way File > Open does. */
function reopen(edit?: (doc: Record<string, unknown>) => void, after?: (ws: ReturnType<typeof parseWorkspace>) => void): string {
  const text = serializeWorkspace({ ...app(), plotWindows: app().windowsForSave() });
  const doc = JSON.parse(text) as Record<string, unknown>;
  edit?.(doc);
  const ws = parseWorkspace(JSON.stringify(doc), VIEWPORT);
  after?.(ws);
  useApp.setState(useApp.getInitialState(), true);
  app().loadWorkspace(ws);
  return text;
}

describe("a saved workspace reopens with each window's Origin page", () => {
  beforeEach(() => vi.mocked(askConfirm).mockClear());

  it("writes one reference per page window, and nothing else of the page", () => {
    const { a, b } = seed();
    const doc = JSON.parse(serializeWorkspace({ ...app(), plotWindows: app().windowsForSave() })) as { windowPages: unknown };
    expect(doc.windowPages).toEqual({ [a]: { figureId: "fig-1", datasetId: "p1" }, [b]: { figureId: "fig-3", datasetId: "p3" } });
  });

  it("a project with no page writes no key", () => {
    useApp.setState(useApp.getInitialState(), true);
    useApp.setState({ datasets: [ds("p1", "Book1")] });
    expect(serializeWorkspace({ ...app(), plotWindows: app().windowsForSave() })).not.toContain("windowPages");
  });

  it("two windows come back with their own page, the focused one live, and the window's view untouched", async () => {
    const { a, b } = seed();
    reopen();
    await vi.waitFor(() => expect(app().windowArrangements[a]).toBeDefined(), { timeout: 15_000 });
    expect(app().focusedWindowId).toBe(b);
    expect(spatialPanelsOf(app().composition)).toHaveLength(2); // B, focused: its page is the live one
    expect(app().windowArrangements[b]?.composition).toBe(app().composition);
    expect(app().windowArrangements[a]?.figureId).toBe("fig-1");
    app().focusWindow(a); // the focus handoff finds A's page like any other
    expect(spatialPanelsOf(app().composition)).toHaveLength(2);
    expect(app().composition).toBe(app().windowArrangements[a]?.composition);
    expect(app().panelFit).toBe("page"); // not reset by an apply
    expect(askConfirm).not.toHaveBeenCalled();
  });

  it("a figure that is gone opens its window on the stack and the status line says why", async () => {
    const { a, b } = seed();
    reopen((doc) => {
      doc.originFigures = (doc.originFigures as { id: string }[]).filter((f) => f.id !== "fig-3" && f.id !== "fig-4");
    });
    await vi.waitFor(() => expect(app().windowArrangements[a]).toBeDefined(), { timeout: 15_000 });
    expect(app().windowArrangements[b]).toBeUndefined();
    expect(app().composition).toBeNull(); // B is focused and has no page
    expect(app().status).toContain("opened without its Origin page");
  });

  it("a page whose layer data is gone opens on the stack, says why, and keeps the other window's page", async () => {
    const { a, b } = seed();
    reopen(undefined, (ws) => {
      ws.datasets = ws.datasets.filter((d) => d.id !== "p4");
    });
    await vi.waitFor(() => expect(app().windowArrangements[a]).toBeDefined(), { timeout: 15_000 });
    expect(app().windowArrangements[b]).toBeUndefined();
    expect(app().status).toContain("opened without its Origin page");
  });

  it("a workspace replaced by a plain one drops the old pages", () => {
    const { a } = seed();
    expect(app().windowArrangements[a]).toBeDefined();
    app().loadWorkspace({ datasets: [ds("q1", "Other")] });
    expect(app().windowArrangements).toEqual({});
  });

  it("a duplicated page window shows the same page, focused or in the background", () => {
    const { a, b } = seed();
    const copyOfB = app().duplicateWindow(b)!; // B is focused: its live page is the source
    expect(app().windowArrangements[copyOfB]?.figureId).toBe("fig-3");
    expect(app().windowArrangements[copyOfB]?.composition).toBe(app().composition);
    const copyOfA = app().duplicateWindow(a)!; // A is in the background: its entry is the source
    expect(app().windowArrangements[copyOfA]?.composition).toBe(app().windowArrangements[a]?.composition);
    app().focusWindow(copyOfA);
    expect(spatialPanelsOf(app().composition)).toHaveLength(2);
  });

  it("a duplicated plain window gains no page", () => {
    seed();
    const plain = app().createWindow("p1");
    const before = app().windowArrangements;
    app().duplicateWindow(plain);
    expect(app().windowArrangements).toBe(before);
  });
});
