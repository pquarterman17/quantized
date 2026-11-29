// The Polygon tool's whole-polygon move (drag inside) and keyboard editing (arrows, [ ] to pick a
// vertex, I to insert, Delete to remove), through the real MapStage toolbar, canvas pointer and key
// events, and the app's Escape ladder.

import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";

import wire from "../../../../tests/fixtures/wire/map_polygon_volume.json";
import type { DataStruct, Dataset } from "../../lib/types";
import { useGlobalShortcuts } from "../../useGlobalShortcuts";
import { useApp } from "../../store/useApp";
import { dataToPx } from "./mapRender";
import MapStage from "./MapStage";

class MockResizeObserver {
  observe() {}
  unobserve() {}
  disconnect() {}
}

const DS: Dataset = { id: "ft", name: "field_temp.csv", data: wire.dataset as unknown as DataStruct };
const W = 600;
const H = 400;
const AXES = { xAxis: [0, 10], yAxis: [0, 8], zGrid: [], xLabel: "Field", xUnit: "T", yLabel: "Temp", yUnit: "K", zLabel: "Signal", zUnit: "V", zMin: 0, zMax: 1 };
const px = (x: number, y: number): [number, number] => dataToPx(AXES, W, H, x, y)!;
const POLY = wire.region.points as [number, number][];
// One map cell of the 100 x 100 resampled grid the offline map draws (mapRes 100): the keyboard's step.
const CX = 10 / 99;
const CY = 8 / 99;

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
  vi.clearAllMocks();
  useApp.getState().loadWorkspace({ datasets: [DS], activeId: "ft" });
  useApp.setState({ mapRes: 100, mapRoi: null, mapRuler: null, mapPolygon: null, savedRois: [], history: [], future: [], status: "" });
});

function Harness() {
  useGlobalShortcuts();
  return <MapStage />;
}

async function mapReady() {
  await waitFor(() => expect(useApp.getState().status).toMatch(/offline grid/));
}
const press = (canvas: HTMLElement, at: [number, number]) => {
  fireEvent.pointerDown(canvas, { clientX: at[0], clientY: at[1], button: 0 });
  fireEvent.pointerUp(canvas, { clientX: at[0], clientY: at[1], button: 0 });
};
const pts = () => useApp.getState().mapPolygon!.points;
const copy = () => pts().map((p) => [...p]);
const key = (c: HTMLElement, k: string, extra: object = {}) => fireEvent.keyDown(c, { key: k, ...extra });
const edges = (a: number[][]) => a.map((p, i) => [a[(i + 1) % a.length]![0]! - p[0]!, a[(i + 1) % a.length]![1]! - p[1]!]);

async function drawClosed() {
  const view = render(<Harness />);
  await mapReady();
  fireEvent.click(screen.getByRole("button", { name: "Polygon ROI" }));
  const canvas = view.container.querySelector("canvas")!;
  POLY.forEach((p) => press(canvas, px(p[0], p[1])));
  fireEvent.keyDown(canvas, { key: "Enter" });
  return { view, canvas };
}

describe("Polygon tool: move the whole polygon", () => {
  it("dragging inside shifts every vertex by one common amount in data units", async () => {
    const { canvas } = await drawClosed();
    const before = copy();
    const from = px(4.5, 4);
    const to = px(5.5, 3);
    fireEvent.pointerDown(canvas, { clientX: from[0], clientY: from[1], button: 0 });
    fireEvent.pointerMove(canvas, { clientX: to[0], clientY: to[1] });
    fireEvent.pointerUp(canvas, { clientX: to[0], clientY: to[1], button: 0 });
    const after = pts();
    expect(after).toHaveLength(4);
    const dx = after[0]![0]! - before[0]![0]!;
    const dy = after[0]![1]! - before[0]![1]!;
    expect(Math.abs(dx - 1)).toBeLessThan(0.1);
    expect(Math.abs(dy + 1)).toBeLessThan(0.1);
    before.forEach((p, i) => {
      expect(after[i]![0]!).toBeCloseTo(p[0]! + dx, 12);
      expect(after[i]![1]!).toBeCloseTo(p[1]! + dy, 12);
    });
    edges(after).forEach((e, i) => {
      expect(e[0]!).toBeCloseTo(edges(before)[i]![0]!, 12);
      expect(e[1]!).toBeCloseTo(edges(before)[i]![1]!, 12);
    });
  });

  it("is held inside the map: dragging far out stops at the edge without changing the shape", async () => {
    const { canvas } = await drawClosed();
    const before = copy();
    const from = px(4.5, 4);
    fireEvent.pointerDown(canvas, { clientX: from[0], clientY: from[1], button: 0 });
    fireEvent.pointerMove(canvas, { clientX: W + 500, clientY: from[1] });
    fireEvent.pointerUp(canvas, { clientX: W + 500, clientY: from[1], button: 0 });
    const after = pts();
    expect(Math.max(...after.map((p) => p[0]!))).toBeCloseTo(10, 9);
    edges(after).forEach((e, i) => expect(e[0]!).toBeCloseTo(edges(before)[i]![0]!, 12));
  });

  it("Escape mid-drag puts the polygon back exactly", async () => {
    const { canvas } = await drawClosed();
    const before = copy();
    const from = px(4.5, 4);
    const to = px(6, 2);
    fireEvent.pointerDown(canvas, { clientX: from[0], clientY: from[1], button: 0 });
    fireEvent.pointerMove(canvas, { clientX: to[0], clientY: to[1] });
    expect(pts()).not.toEqual(before);
    fireEvent.keyDown(canvas, { key: "Escape" });
    await waitFor(() => expect(pts()).toEqual(before));
  });

  it("a plain click inside changes nothing", async () => {
    const { canvas } = await drawClosed();
    const before = copy();
    press(canvas, px(4.5, 4));
    expect(pts()).toEqual(before);
  });
});

describe("Polygon tool: keyboard", () => {
  it("arrows move the whole polygon one cell (Shift: ten, held inside the map)", async () => {
    const { canvas } = await drawClosed();
    const before = copy();
    key(canvas, "ArrowRight");
    pts().forEach((p, i) => {
      expect(p[0]!).toBeCloseTo(before[i]![0]! + CX, 9);
      expect(p[1]!).toBe(before[i]![1]!);
    });
    key(canvas, "ArrowLeft");
    pts().forEach((p, i) => expect(p[0]!).toBeCloseTo(before[i]![0]!, 9));
    key(canvas, "ArrowUp");
    pts().forEach((p, i) => expect(p[1]!).toBeCloseTo(before[i]![1]! + CY, 9));
    const edge = Math.max(...pts().map((p) => p[0]!));
    key(canvas, "ArrowRight", { shiftKey: true });
    expect(Math.max(...pts().map((p) => p[0]!))).toBeCloseTo(edge + 10 * CX, 9);
    for (let k = 0; k < 6; k++) key(canvas, "ArrowRight", { shiftKey: true }); // past the map's edge: stops there
    expect(Math.max(...pts().map((p) => p[0]!))).toBeCloseTo(10, 9);
  });

  it("[ and ] pick a vertex, announced; the arrows then move only that vertex", async () => {
    const { view, canvas } = await drawClosed();
    const before = copy();
    key(canvas, "]");
    key(canvas, "]");
    expect(useApp.getState().status).toMatch(/vertex 2 of 4 selected/);
    expect(view.container.querySelector('[data-selected="true"]')).not.toBeNull();
    key(canvas, "ArrowDown");
    const after = pts();
    expect(after[1]![1]!).toBeCloseTo(before[1]![1]! - CY, 9);
    expect(after[1]![0]!).toBe(before[1]![0]!);
    expect([after[0], after[2], after[3]]).toEqual([before[0], before[2], before[3]]);
    key(canvas, "[");
    key(canvas, "[");
    expect(useApp.getState().status).toMatch(/no vertex selected/);
    key(canvas, "["); // from none, back to the last vertex
    expect(useApp.getState().status).toMatch(/vertex 4 of 4 selected/);
  });

  it("I adds a vertex at the middle of the edge after the selected one; the others stay exact", async () => {
    const { canvas } = await drawClosed();
    const before = copy();
    key(canvas, "i");
    expect(pts()).toEqual(before); // nothing selected: refused
    expect(useApp.getState().status).toMatch(/select a vertex/);
    key(canvas, "]");
    key(canvas, "i");
    const after = pts();
    expect(after).toHaveLength(5);
    expect(after[1]![0]!).toBe((before[0]![0]! + before[1]![0]!) / 2);
    expect(after[1]![1]!).toBe((before[0]![1]! + before[1]![1]!) / 2);
    expect([after[0], after[2], after[3], after[4]]).toEqual(before);
    key(canvas, "ArrowRight"); // the new vertex is the selected one
    expect(pts()[1]![0]!).toBeCloseTo((before[0]![0]! + before[1]![0]!) / 2 + CX, 9);
    expect(pts()[0]).toEqual(before[0]);
  });

  it("Delete removes the selected vertex, refuses below 3, and with none selected removes the polygon", async () => {
    const { canvas } = await drawClosed();
    const before = copy();
    key(canvas, "]");
    key(canvas, "]");
    key(canvas, "Delete");
    expect(pts()).toEqual([before[0], before[2], before[3]]);
    key(canvas, "]");
    key(canvas, "Delete"); // three vertices: removing one leaves no area
    expect(pts()).toHaveLength(3);
    expect(useApp.getState().status).toMatch(/Cannot remove this vertex/);
    key(canvas, "["); // back to none
    key(canvas, "Delete");
    expect(useApp.getState().mapPolygon).toBeNull();
  });

  it("does nothing while the Polygon tool is not armed", async () => {
    const { canvas } = await drawClosed();
    fireEvent.click(screen.getByRole("button", { name: "Polygon ROI" })); // disarm
    const before = copy();
    key(canvas, "ArrowRight");
    key(canvas, "]");
    expect(pts()).toEqual(before);
  });
});
