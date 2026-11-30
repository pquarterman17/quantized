// Pass 23 W1 through the real window layout: an Origin graph of two layers is a spatial page. Two windows, a focus switch
// (a press on the other frame), and back. The page window draws its two panels whether it holds focus (PlotStage) or not
// (BackgroundPlotWindow), and a re-open of its figure from the Library focuses it instead of opening a third window.

import { fireEvent, render, waitFor } from "@testing-library/react";
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";

import { openOriginFigure } from "../Library/libraryOpen";
import type { Dataset, DataStruct } from "../../lib/types";
import { loadOriginApplyLibs } from "../../store/originApplyLibs";
import { useApp } from "../../store/useApp";
import WindowCanvas from "./WindowCanvas";

const { created, MockUPlot } = vi.hoisted(() => {
  const created: { target: unknown }[] = [];
  class MockUPlot {
    scales = { x: { min: 0, max: 1 } };
    series: unknown[] = [];
    constructor(_opts: unknown, _data: unknown, target?: unknown) {
      created.push({ target });
    }
    destroy(): void {}
    setSize(): void {}
    setScale(): void {}
    setSeries(): void {}
    redraw(): void {}
    batch(fn: () => void): void {
      fn();
    }
  }
  return { created, MockUPlot };
});
vi.mock("uplot", () => ({ default: MockUPlot }));
vi.mock("../overlays/ConfirmDialog", () => ({ askConfirm: vi.fn() }));

class MockResizeObserver {
  observe(): void {}
  disconnect(): void {}
}
beforeAll(async () => {
  vi.stubGlobal("ResizeObserver", MockResizeObserver);
  await loadOriginApplyLibs();
  await import("./BackgroundPlotWindow");
});
afterAll(() => vi.unstubAllGlobals());

const book = (name: string): DataStruct => ({
  time: [1, 2, 3],
  values: [[10, 1, 5], [20, 1, 6], [30, 2, 7]],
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

beforeEach(() => {
  created.length = 0;
  useApp.setState(useApp.getInitialState(), true);
  const plain: Dataset = { id: "o1", name: "o1.csv", data: { ...book("o1"), metadata: {} } };
  useApp.setState({
    datasets: [{ id: "p1", name: "Book1", data: book("Book1") }, { id: "p2", name: "Book2", data: book("Book2") }, plain],
    originFigures: [layer("fig-1", 1, "p1", "Book1"), layer("fig-2", 2, "p2", "Book2")],
  });
});

/** The uPlot panels currently mounted inside one window frame. */
const panelsIn = (frame: Element): number => created.filter((c) => (c.target as Element).isConnected && frame.contains(c.target as Element)).length;
const frameOf = (container: HTMLElement, windowId: string): Element => {
  const frames = [...container.querySelectorAll(".qzk-plotwin")];
  const i = app().plotWindows.findIndex((w) => w.id === windowId);
  return frames[i]!;
};

describe("WindowCanvas — a window keeps its own page (pass 23 W1)", () => {
  it("draws the page's two panels focused, unfocused, and focused again", async () => {
    const page = app().focusedWindowId!;
    app().applyOriginFigure("fig-1");
    const other = app().createWindow("o1");
    const { container } = render(<WindowCanvas />);
    await waitFor(() => expect(panelsIn(frameOf(container, page))).toBe(2));

    fireEvent.pointerDown(frameOf(container, other), { clientX: 5, clientY: 5, button: 0 });
    await waitFor(() => expect(app().focusedWindowId).toBe(other));
    // Unfocused, the page window still draws its two layers (it used to draw the 3-channel stack of its first sheet).
    await waitFor(() => expect(panelsIn(frameOf(container, page))).toBe(2));
    expect(app().plotWindows.find((w) => w.id === page)?.datasetId).toBe("p1");

    fireEvent.pointerDown(frameOf(container, page), { clientX: 5, clientY: 5, button: 0 });
    await waitFor(() => expect(app().focusedWindowId).toBe(page));
    await waitFor(() => expect(panelsIn(frameOf(container, page))).toBe(2));
    expect(app().stackMode).toBe(true);
  });

  it("a Library open of its figure focuses the page window and opens no new one", async () => {
    const page = app().focusedWindowId!;
    app().applyOriginFigure("fig-1");
    const other = app().createWindow("o1");
    const { container } = render(<WindowCanvas />);
    fireEvent.pointerDown(frameOf(container, other), { clientX: 5, clientY: 5, button: 0 });
    await waitFor(() => expect(app().focusedWindowId).toBe(other));
    const count = app().plotWindows.length;

    openOriginFigure("fig-1");
    await waitFor(() => expect(app().focusedWindowId).toBe(page));
    expect(app().plotWindows).toHaveLength(count);
    await waitFor(() => expect(panelsIn(frameOf(container, page))).toBe(2));
  });
});
