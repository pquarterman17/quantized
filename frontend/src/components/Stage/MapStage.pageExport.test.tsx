// The vector export of an imported Origin page draws what the screen draws: the page's own list until a map is picked, then the picked map.
// on the payload the canvas paints, its colour scale and range while the user has not picked a colormap, and the user's pick
// winning over it. The figure is the one the import kept (`originFigures`); nothing of it lives in the window.
import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";

import { EMPTY_MAP_VIEWS } from "../../lib/mapView";
import type { OriginFigureEntry } from "../../lib/originFigures";
import type { Dataset, OriginFigure } from "../../lib/types";
import { useApp } from "../../store/useApp";
import MapStage from "./MapStage";
import * as mapRender from "./mapRender";
import { exportMapFigure } from "../../lib/api/mapFigure";
import { askParams } from "../overlays/ParamDialog";

vi.mock("../overlays/ParamDialog", () => ({ askParams: vi.fn() }));
vi.mock("../../lib/api/mapFigure", () => ({ exportMapFigure: vi.fn(() => Promise.resolve()) }));
vi.mock("./mapRender", async (orig) => ({ ...(await orig<typeof import("./mapRender")>()), draw: vi.fn(() => null) }));

const matrix: Dataset = (() => {
  const values: number[][] = [];
  for (let j = 1; j <= 3; j++) for (let i = 1; i <= 3; i++) values.push([i, j, (i + j) / 6]);
  return {
    id: "m1", name: "Matrix01",
    data: { time: values.map((r) => r[0]), values, labels: ["X", "Y", "Z"], units: ["", "", ""], metadata: { is2D: true, map_shape: [3, 3], origin_book: "Matrix01" } },
  };
})();
const figure = {
  name: "Figure", layer: 1, x_from: 0.5, x_to: 3.5, x_log: false, y_from: 3.5, y_to: 0.5, y_log: false, n_curves: 0, annotations: [], curves: [],
  x_step: 1, y_step: -1, x_title: "Predicted", y_title: "True", map: { book: "Matrix01", kind: "heatmap" }, map_colorbar_title: "Proportion",
  map_scale: { range: [0, 1], colors: ["#f7fbff", "#08306b"] }, annotation_marks: [{ text: "0.97", x: 0.6, y: 0.8 }],
} as unknown as OriginFigure;
const entries: OriginFigureEntry[] = [{ id: "L1", stem: "P", datasetId: "m1", siblingIds: ["m1"], figure }];

class FakeResizeObserver {
  observe() {}
  unobserve() {}
  disconnect() {}
}
beforeAll(() => {
  vi.stubGlobal("ResizeObserver", FakeResizeObserver);
  vi.stubGlobal("fetch", () => Promise.reject(new Error("offline")));
  Object.defineProperty(HTMLElement.prototype, "clientWidth", { configurable: true, value: 600 });
  Object.defineProperty(HTMLElement.prototype, "clientHeight", { configurable: true, value: 400 });
});
afterAll(() => vi.unstubAllGlobals());
beforeEach(() => {
  vi.mocked(mapRender.draw).mockClear();
  useApp.setState({ mapViews: EMPTY_MAP_VIEWS, status: "", antialias: true, originFigures: entries });
});



const picker = () => screen.getByRole("combobox", { name: /colormap/i }) as HTMLSelectElement;

async function exported() {
  vi.mocked(exportMapFigure).mockClear();
  useApp.setState({ status: "" });
  vi.mocked(askParams).mockResolvedValue({ fmt: "svg", style: "default", title: "" });
  fireEvent.click(await screen.findByTitle(/^Export map/));
  await waitFor(() => expect(useApp.getState().status).toMatch(/^exported /));
  return vi.mocked(exportMapFigure).mock.calls[0]![0];
}

describe("the export of an imported page follows the Colormap pick", () => {
  it("sends the page's list until viridis is picked, then viridis", async () => {
    useApp.getState().loadWorkspace({ datasets: [matrix], activeId: "m1" });
    useApp.setState({ originFigures: entries });
    render(<MapStage />);
    await waitFor(() => expect(picker().value).toBe("Origin (imported)"));
    const before = await exported();
    expect(before.page?.palette).toEqual(["#f7fbff", "#08306b"]);
    fireEvent.change(picker(), { target: { value: "viridis" } });
    await waitFor(() => expect(picker().value).toBe("viridis"));
    const after = await exported();
    expect(after.page?.palette).toBeUndefined();
    expect(after.cmap).toBe("viridis");
  });
});
