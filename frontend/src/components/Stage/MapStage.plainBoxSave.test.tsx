// A box on a plain map, saved from the ROI cuts panel's Saved ROIs card (the real button), and a polygon drawn
// with the real Polygon tool, captured into a tool's analysis selection with every vertex.

import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";

import wire from "../../../../tests/fixtures/wire/map_polygon_volume.json";
import type { DataStruct, Dataset } from "../../lib/types";
import { seedAnalysisSelection, useAnalysisSelection } from "../../store/analysisSelection";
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

const Harness = () => (<><MapStage /><RoiCutsPanel /></>);
const press = (canvas: HTMLElement, at: [number, number]) => {
  fireEvent.pointerDown(canvas, { clientX: at[0], clientY: at[1], button: 0 });
  fireEvent.pointerUp(canvas, { clientX: at[0], clientY: at[1], button: 0 });
};

describe("a box on a plain map", () => {
  it("is saved from the Saved ROIs card and applied back with its bounds and channel names", async () => {
    render(<Harness />);
    await waitFor(() => expect(useApp.getState().status).toMatch(/offline grid/));
    const box = { space: "map" as const, axes: ["Field", "Temp"] as [string, string], x0: 2, x1: 6, y0: 1, y1: 5 };
    useApp.getState().setMapRoi(box);
    fireEvent.click(screen.getByText("Saved ROIs"));
    fireEvent.change(screen.getByPlaceholderText("name"), { target: { value: "domain" } });
    const save = await screen.findByRole("button", { name: "Save" });
    expect(save).toBeEnabled();
    fireEvent.click(save);
    expect(useApp.getState().savedRois[0]).toMatchObject({ kind: "rect", name: "domain", rect: box });
    useApp.getState().setMapRoi(null);
    fireEvent.click(screen.getByRole("button", { name: "Apply" }));
    expect(useApp.getState().mapRoi).toEqual(box);
  });
});

describe("a polygon drawn on a map, captured into a tool's selection", () => {
  it("keeps every vertex and the channel names, not its bounding box", async () => {
    const view = render(<Harness />);
    await waitFor(() => expect(useApp.getState().status).toMatch(/offline grid/));
    fireEvent.click(screen.getByRole("button", { name: "Polygon ROI" }));
    const canvas = view.container.querySelector("canvas")!;
    POLY.forEach((p) => press(canvas, px(p[0], p[1])));
    fireEvent.keyDown(canvas, { key: "Enter" });
    const drawn = useApp.getState().mapPolygon!;
    expect(drawn.points).toHaveLength(POLY.length);
    seedAnalysisSelection("curve-fit", "tool-default");
    const roi = useAnalysisSelection.getState().selection!.items[0]!.roi;
    expect(roi).toEqual({ kind: "polygon", value: drawn });
    // An edit after the capture does not reach back into the recorded copy.
    useApp.getState().setMapPolygon({ ...drawn, points: drawn.points.slice(0, 3) });
    expect((roi as { value: { points: unknown[] } }).value.points).toHaveLength(POLY.length);
  });
});
