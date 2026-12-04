// The map's colour bar opens its popup: a double-click on the bar (wherever its look puts it), the toolbar button and the
// map's menu. A double-click anywhere else on the map keeps its own meaning (a text label), and a saved look reaches the
// payload the canvas and every overlay share (the plot rectangle follows the bar).

import { act, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";

import { EMPTY_MAP_VIEWS } from "../../lib/mapView";
import type { Dataset } from "../../lib/types";
import { useAnnotationTextDialog } from "../../store/annotationTextDialog";
import { useFigureDialog } from "../../store/figureDialogs";
import { useApp } from "../../store/useApp";
import { applyMapLook } from "../overlays/figuredialogs/mapLookApply";
import MapStage from "./MapStage";
import { plotRect } from "./mapRender";
import { mapMargins } from "./mapTextLayout";

const W = 600;
const H = 400;

class MockResizeObserver {
  observe() {}
  unobserve() {}
  disconnect() {}
}

function grid(id: string): Dataset {
  const values: number[][] = [];
  for (let i = 0; i < 4; i++) for (let j = 0; j < 4; j++) values.push([i, j, 10 * i + j]);
  return { id, name: id, data: { time: values.map((_, k) => k), values, labels: ["X", "Y", "Z"], units: ["mm", "s", "cts"], metadata: {} } };
}

let widthSpy: PropertyDescriptor | undefined;
let heightSpy: PropertyDescriptor | undefined;
beforeAll(() => {
  vi.stubGlobal("ResizeObserver", MockResizeObserver);
  vi.stubGlobal("fetch", () => Promise.reject(new Error("offline")));
  widthSpy = Object.getOwnPropertyDescriptor(HTMLElement.prototype, "clientWidth");
  heightSpy = Object.getOwnPropertyDescriptor(HTMLElement.prototype, "clientHeight");
  Object.defineProperty(HTMLElement.prototype, "clientWidth", { configurable: true, value: W });
  Object.defineProperty(HTMLElement.prototype, "clientHeight", { configurable: true, value: H });
});
afterAll(() => {
  vi.unstubAllGlobals();
  if (widthSpy) Object.defineProperty(HTMLElement.prototype, "clientWidth", widthSpy);
  if (heightSpy) Object.defineProperty(HTMLElement.prototype, "clientHeight", heightSpy);
});
beforeEach(() => {
  useAnnotationTextDialog.getState().close();
  useFigureDialog.setState({ open: null });
  useApp.getState().loadWorkspace({ datasets: [grid("ds-a")], activeId: "ds-a" });
  useApp.setState({ mapViews: EMPTY_MAP_VIEWS, mapRes: 50, history: [], future: [], status: "" });
});

async function ready() {
  const view = render(<MapStage />);
  await waitFor(() => expect(useApp.getState().status).toMatch(/offline grid/));
  await act(async () => {});
  return view.container.querySelector("canvas")!;
}

describe("the colour bar opens the Colour map popup", () => {
  it("a double-click on the bar opens it for this dataset", async () => {
    const canvas = await ready();
    fireEvent.doubleClick(canvas, { clientX: W - mapMargins(W).right + 16 + 7, clientY: H / 2 });
    expect(useFigureDialog.getState().open).toEqual({ kind: "colorMap", datasetId: "ds-a", windowId: undefined });
    expect(useAnnotationTextDialog.getState().resolve).toBeNull();
  });

  it("a double-click on the map itself still asks for a text label", async () => {
    const canvas = await ready();
    fireEvent.doubleClick(canvas, { clientX: 150, clientY: 150 });
    expect(useFigureDialog.getState().open).toBeNull();
    await waitFor(() => expect(useAnnotationTextDialog.getState().resolve).not.toBeNull());
  });

  it("the bar's place follows its look: left, the old right-hand spot is the plot, the left edge is the bar", async () => {
    applyMapLook("ds-a", { bar: { side: "left" } });
    const canvas = await ready();
    fireEvent.doubleClick(canvas, { clientX: W - 60, clientY: H / 2 });
    expect(useFigureDialog.getState().open).toBeNull();
    fireEvent.doubleClick(canvas, { clientX: 40, clientY: H / 2 });
    expect(useFigureDialog.getState().open).toMatchObject({ kind: "colorMap" });
  });

  it("the toolbar's Colours button opens it", async () => {
    await ready();
    fireEvent.click(screen.getByRole("button", { name: "Colours and colour bar" }));
    expect(useFigureDialog.getState().open).toMatchObject({ kind: "colorMap", datasetId: "ds-a" });
  });

  it("a hidden bar gives its room to the plot (the rectangle every overlay uses)", () => {
    const p = { xAxis: [0, 1], yAxis: [0, 1], zGrid: [[1, 2], [3, 4]], xLabel: "", xUnit: "mm", yLabel: "", yUnit: "s", zLabel: "", zUnit: "", zMin: 1, zMax: 4 };
    const shown = plotRect(p, W, H);
    const hidden = plotRect({ ...p, bar: { show: false, side: "right", width: 5, length: 100, title: null, step: null, digits: null, format: null, size: null, bold: false, italic: false } }, W, H);
    expect(hidden.w).toBeGreaterThan(shown.w + 50);
  });
});
