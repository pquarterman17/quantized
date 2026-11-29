// The Polygon tool's editing gestures and the saved polygon, at the layer the user touches: the real
// MapStage toolbar and canvas pointer events (double-click an edge to add a vertex, Alt-click a vertex to
// remove it), then the ROI cuts panel's Saved ROIs card for a polygon drawn on a plain map.

import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";

import wire from "../../../../tests/fixtures/wire/map_polygon_volume.json";
import type { DataStruct, Dataset } from "../../lib/types";
import { useGlobalShortcuts } from "../../useGlobalShortcuts";
import { useApp } from "../../store/useApp";
import RoiCutsPanel from "../workshops/roicuts/RoiCutsPanel";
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
  return (
    <>
      <MapStage />
      <RoiCutsPanel />
    </>
  );
}

async function mapReady() {
  await waitFor(() => expect(useApp.getState().status).toMatch(/offline grid/));
}

const press = (canvas: HTMLElement, at: [number, number], extra: object = {}) => {
  fireEvent.pointerDown(canvas, { clientX: at[0], clientY: at[1], button: 0, ...extra });
  fireEvent.pointerUp(canvas, { clientX: at[0], clientY: at[1], button: 0, ...extra });
};
const dbl = (canvas: HTMLElement, at: [number, number]) => {
  press(canvas, at);
  press(canvas, at);
  fireEvent.doubleClick(canvas, { clientX: at[0], clientY: at[1] });
};
const arm = () => fireEvent.click(screen.getByRole("button", { name: "Polygon ROI" }));
const closedCount = (c: HTMLElement) => c.querySelectorAll('[data-roi-handle^="polygon-"]').length;
const area = (pts: number[][]) =>
  Math.abs(pts.reduce((a, p, i) => a + p[0]! * pts[(i + 1) % pts.length]![1]! - pts[(i + 1) % pts.length]![0]! * p[1]!, 0) / 2);
const mid = (a: [number, number], b: [number, number]): [number, number] => [(a[0] + b[0]) / 2, (a[1] + b[1]) / 2];

async function drawClosed() {
  const view = render(<Harness />);
  await mapReady();
  arm();
  const canvas = view.container.querySelector("canvas")!;
  POLY.forEach((p) => press(canvas, px(p[0], p[1])));
  fireEvent.keyDown(canvas, { key: "Enter" });
  return { view, canvas };
}
const pts = () => useApp.getState().mapPolygon!.points;

describe("Polygon tool: insert and remove vertices", () => {
  it("a double-click on an edge adds a vertex there; the others keep their exact coordinates", async () => {
    const { view, canvas } = await drawClosed();
    const before = pts().map((p) => [...p]);
    dbl(canvas, mid(px(before[1]![0]!, before[1]![1]!), px(before[2]![0]!, before[2]![1]!)));
    const after = pts();
    expect(after).toHaveLength(5);
    expect(closedCount(view.container)).toBe(5);
    expect([after[0], after[1], after[3], after[4]]).toEqual(before); // bit-identical
    expect(area(after)).toBeCloseTo(area(before), 1); // on the old edge: same area, to the pixel grid
    const [x, y] = after[2]!;
    const [x1, y1] = before[1]!;
    const [x2, y2] = before[2]!;
    expect(Math.abs((x - x1) * (y2 - y1) - (y - y1) * (x2 - x1))).toBeLessThan(0.02 * Math.hypot(x2 - x1, y2 - y1));
  });

  it("a single press on an edge starts no new outline and the polygon stays", async () => {
    const { view, canvas } = await drawClosed();
    const before = pts().map((p) => [...p]);
    press(canvas, mid(px(before[0]![0]!, before[0]![1]!), px(before[1]![0]!, before[1]![1]!)));
    expect(pts()).toEqual(before);
    expect(view.container.querySelectorAll('[data-roi-handle^="draft-"]').length).toBe(0);
  });

  it("a double-click away from the outline changes nothing", async () => {
    const { canvas } = await drawClosed();
    const before = pts().map((p) => [...p]);
    const c = px(5, 5.5);
    fireEvent.doubleClick(canvas, { clientX: c[0], clientY: c[1] });
    expect(pts()).toEqual(before);
  });

  it("an inserted vertex can then be dragged like any other", async () => {
    const { canvas } = await drawClosed();
    const p0 = pts();
    const at = mid(px(p0[0]![0]!, p0[0]![1]!), px(p0[1]![0]!, p0[1]![1]!));
    dbl(canvas, at);
    const to = px(5, 1);
    fireEvent.pointerDown(canvas, { clientX: at[0], clientY: at[1], button: 0 });
    fireEvent.pointerMove(canvas, { clientX: to[0], clientY: to[1] });
    fireEvent.pointerUp(canvas, { clientX: to[0], clientY: to[1], button: 0 });
    expect(Math.abs(pts()[1]![0]! - 5)).toBeLessThan(0.06);
    expect(Math.abs(pts()[1]![1]! - 1)).toBeLessThan(0.06);
  });

  it("Alt-click on a vertex removes it; a plain click does not", async () => {
    const { view, canvas } = await drawClosed();
    const before = pts().map((p) => [...p]);
    const at = px(before[2]![0]!, before[2]![1]!);
    press(canvas, at);
    expect(pts()).toEqual(before);
    press(canvas, at, { altKey: true });
    expect(pts()).toEqual([before[0], before[1], before[3]]);
    expect(closedCount(view.container)).toBe(3);
  });

  it("refuses to remove a vertex that would leave fewer than 3, and says why", async () => {
    const { canvas } = await drawClosed();
    press(canvas, px(pts()[3]![0]!, pts()[3]![1]!), { altKey: true });
    expect(pts()).toHaveLength(3);
    const keep = pts().map((p) => [...p]);
    press(canvas, px(keep[0]![0]!, keep[0]![1]!), { altKey: true });
    expect(pts()).toEqual(keep);
    expect(useApp.getState().status).toMatch(/Cannot remove this vertex: A polygon needs at least 3 vertices/);
  });
});

describe("a polygon drawn on a plain map, saved from the ROI cuts panel", () => {
  it("saves under a name and applies back with its exact vertices", async () => {
    const { canvas } = await drawClosed();
    const drawn = useApp.getState().mapPolygon!;
    expect(drawn.space).toBe("map");
    fireEvent.click(screen.getByText("Saved ROIs"));
    fireEvent.change(screen.getByPlaceholderText("name"), { target: { value: "domain" } });
    const save = screen.getByRole("button", { name: "Save" });
    expect(save).toBeEnabled();
    fireEvent.click(save);
    expect(useApp.getState().savedRois[0]).toMatchObject({ kind: "polygon", name: "domain" });
    fireEvent.keyDown(canvas, { key: "Delete" });
    expect(useApp.getState().mapPolygon).toBeNull();
    fireEvent.click(screen.getByRole("button", { name: "Apply" }));
    expect(useApp.getState().mapPolygon).toEqual(drawn);
  });
});
