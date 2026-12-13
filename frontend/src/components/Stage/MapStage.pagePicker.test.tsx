// The Colormap picker over an imported page names what is drawn (#1428 C2). Setup as MapStage.page.test.tsx; was: an imported Origin heat-map page in the REAL map window (MapStage): cells not smoothing, the page's frame / notes / titles
// on the payload the canvas paints, its colour scale and range while the user has not picked a colormap, and the user's pick
// winning over it. The figure is the one the import kept (`originFigures`); nothing of it lives in the window.
import { act, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";

import { COLORMAPS } from "../../lib/colormap";
import { EMPTY_MAP_VIEWS } from "../../lib/mapView";
import type { OriginFigureEntry } from "../../lib/originFigures";
import type { Dataset, OriginFigure } from "../../lib/types";
import { useApp } from "../../store/useApp";
import MapStage from "./MapStage";
import * as mapRender from "./mapRender";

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

describe("the Colormap picker over an imported page", () => {
  it("names the page's own colours while they are drawn, and a pick takes over", async () => {
    useApp.getState().loadWorkspace({ datasets: [matrix], activeId: "m1" });
    useApp.setState({ originFigures: entries });
    const { unmount } = render(<MapStage />);
    await waitFor(() => expect(picker().value).toBe("Origin (imported)"));
    expect([...picker().options].map((o) => o.value)).toContain("viridis");
    unmount();
    useApp.getState().setMapColormap("m1", "magma");
    render(<MapStage />);
    await waitFor(() => expect(picker().value).toBe("magma"));
    expect([...picker().options].map((o) => o.value)).not.toContain("Origin (imported)");
  });

  it("picking viridis over the page takes over from the page's colours, and Undo restores them", async () => {
    useApp.getState().loadWorkspace({ datasets: [matrix], activeId: "m1" });
    useApp.setState({ originFigures: entries });
    render(<MapStage />);
    await waitFor(() => expect(picker().value).toBe("Origin (imported)"));
    const lastCmap = () => vi.mocked(mapRender.draw).mock.calls.filter((c) => c[2] !== null).at(-1)?.[3];
    await waitFor(() => expect(Array.isArray(lastCmap()) && (lastCmap() as unknown[]).length).toBe(2)); // the page's own stops
    fireEvent.change(picker(), { target: { value: "viridis" } });
    await waitFor(() => expect(picker().value).toBe("viridis"));
    await waitFor(() => expect(lastCmap()).toEqual([...COLORMAPS.viridis]));
    expect([...picker().options].map((o) => o.value)).not.toContain("Origin (imported)");
    act(() => useApp.getState().undo());
    await waitFor(() => expect(picker().value).toBe("Origin (imported)"));
    await waitFor(() => expect((lastCmap() as unknown[]).length).toBe(2));
  });

  it("says viridis for an ordinary map", async () => {
    useApp.getState().loadWorkspace({ datasets: [matrix], activeId: "m1" });
    useApp.setState({ originFigures: [] });
    render(<MapStage />);
    await waitFor(() => expect(picker().value).toBe("viridis"));
  });
});
