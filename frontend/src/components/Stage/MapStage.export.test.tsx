// MapStage ⤓ — the toolbar's export button sends THIS map's payload and view
// (colormap, log scale) to the vector map-figure route. Scaffolding mirrors
// MapStage.mapView.test.tsx: a stubbed host box and an offline regrid; the
// export's own status line is the state the test waits on.

import { act, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("../overlays/ParamDialog", () => ({ askParams: vi.fn() }));
vi.mock("../../lib/api/mapFigure", () => ({ exportMapFigure: vi.fn(() => Promise.resolve()) }));
vi.mock("../../lib/plotExport", async (importOriginal) => ({ ...(await importOriginal<typeof import("../../lib/plotExport")>()), exportCanvasPng: vi.fn() }));

import { exportMapFigure } from "../../lib/api/mapFigure";
import { exportCanvasPng } from "../../lib/plotExport";
import { EMPTY_MAP_VIEWS } from "../../lib/mapView";
import type { Dataset } from "../../lib/types";
import { useApp } from "../../store/useApp";
import { askParams } from "../overlays/ParamDialog";
import MapStage from "./MapStage";

class MockResizeObserver {
  observe() {}
  unobserve() {}
  disconnect() {}
}

function grid(id: string): Dataset {
  const values: number[][] = [];
  for (let i = 0; i < 4; i++) for (let j = 0; j < 4; j++) values.push([i, j, 1 + i * 4 + j]);
  return {
    id,
    name: `${id}.dat`,
    data: {
      time: values.map((_, k) => k),
      values,
      labels: ["X", "Y", "Signal"],
      units: ["mm", "mm", "V"],
      metadata: {},
    },
  };
}

let widthSpy: PropertyDescriptor | undefined;
let heightSpy: PropertyDescriptor | undefined;

beforeAll(() => {
  vi.stubGlobal("ResizeObserver", MockResizeObserver);
  vi.stubGlobal("fetch", () => Promise.reject(new Error("offline")));
  widthSpy = Object.getOwnPropertyDescriptor(HTMLElement.prototype, "clientWidth");
  heightSpy = Object.getOwnPropertyDescriptor(HTMLElement.prototype, "clientHeight");
  Object.defineProperty(HTMLElement.prototype, "clientWidth", { configurable: true, value: 600 });
  Object.defineProperty(HTMLElement.prototype, "clientHeight", { configurable: true, value: 400 });
});

afterAll(() => {
  vi.unstubAllGlobals();
  if (widthSpy) Object.defineProperty(HTMLElement.prototype, "clientWidth", widthSpy);
  if (heightSpy) Object.defineProperty(HTMLElement.prototype, "clientHeight", heightSpy);
});

beforeEach(() => {
  vi.mocked(exportMapFigure).mockClear();
  useApp.getState().loadWorkspace({ datasets: [grid("scan")], activeId: "scan" });
  useApp.setState({ mapViews: EMPTY_MAP_VIEWS, mapRes: 50, status: "" });
});

describe("MapStage export", () => {
  it("⤓ exports this map's grid and view through the vector route", async () => {
    vi.mocked(askParams).mockResolvedValue({ fmt: "svg", style: "default", title: "" });
    render(<MapStage />);
    await waitFor(() => expect(useApp.getState().status).toMatch(/offline grid/));
    useApp.getState().setMapColormap("scan", "rdbu");
    useApp.getState().setMapLogZ("scan", true);

    fireEvent.click(await screen.findByTitle(/^Export map/));
    await waitFor(() => expect(useApp.getState().status).toBe("exported scan_map.svg"));

    const body = vi.mocked(exportMapFigure).mock.calls[0]![0];
    expect(body).toMatchObject({
      fmt: "svg",
      kind: "heatmap",
      cmap: "RdBu_r",
      x_label: "X (mm)",
      y_label: "Y (mm)",
      z_label: "Signal (V) — log",
      colorbar_log10: true,
      filename: "scan_map",
    });
    expect(body.z_grid!.length).toBe(body.y_axis!.length);
  });

  it("⤓ PNG is the same figure as the SVG and the PDF (S19: it was the dark, screen-sized canvas)", async () => {
    render(<MapStage />);
    await waitFor(() => expect(useApp.getState().status).toMatch(/offline grid/));
    useApp.getState().setMapLogZ("scan", true);
    const bodyFor = async (fmt: string) => {
      vi.mocked(exportMapFigure).mockClear();
      vi.mocked(exportCanvasPng).mockClear();
      useApp.setState({ status: "" });
      vi.mocked(askParams).mockResolvedValue({ fmt, style: "default", title: "" });
      fireEvent.click(await screen.findByTitle(/^Export map/));
      await waitFor(() => expect(useApp.getState().status).toMatch(/^exported /));
      return vi.mocked(exportMapFigure).mock.calls[0]![0];
    };
    const png = await bodyFor("png");
    expect(exportCanvasPng).not.toHaveBeenCalled(); // not the canvas grab
    expect(useApp.getState().status).toBe("exported scan_map.png");
    const svg = await bodyFor("svg");
    expect({ ...png, fmt: "" }).toEqual({ ...svg, fmt: "" }); // one figure in every format
    expect(png.fmt).toBe("png");
  });

  it("⤓ PNG of the screen is still the canvas as it looks, and sends nothing to the figure route", async () => {
    render(<MapStage />);
    await waitFor(() => expect(useApp.getState().status).toMatch(/offline grid/));
    vi.mocked(exportMapFigure).mockClear();
    vi.mocked(exportCanvasPng).mockClear();
    const saved = new Promise<string>((resolve) => vi.mocked(exportCanvasPng).mockImplementationOnce((_canvas, name) => resolve(name)));
    vi.mocked(askParams).mockResolvedValue({ fmt: "screen-png", style: "default", title: "" });
    fireEvent.click(await screen.findByTitle(/^Export map/));
    expect(await saved).toBe("scan_map.png"); // the canvas grab was saved, under the map's name
    expect(exportMapFigure).not.toHaveBeenCalled();
  });

  it("⤓ draws the polygon ROI only when the dialog says Yes (the real stage, store polygon)", async () => {
    render(<MapStage />);
    await waitFor(() => expect(useApp.getState().status).toMatch(/offline grid/));
    const triangle: [number, number][] = [[0.5, 0.5], [2.5, 0.5], [0.5, 2.5]];
    act(() => useApp.getState().setMapPolygon({ space: "map", axes: ["X", "Y"], points: triangle }));
    const exportWith = async (polygon: string) => {
      vi.mocked(exportMapFigure).mockClear();
      useApp.setState({ status: "" });
      vi.mocked(askParams).mockResolvedValue({ fmt: "svg", style: "default", title: "", polygon });
      fireEvent.click(await screen.findByTitle(/^Export map/));
      await waitFor(() => expect(useApp.getState().status).toBe("exported scan_map.svg"));
      return vi.mocked(exportMapFigure).mock.calls[0]![0];
    };
    expect((await exportWith("Yes")).polygon).toEqual(triangle);
    expect(vi.mocked(askParams).mock.calls.at(-1)![1].some((f) => f.key === "polygon")).toBe(true);
    expect((await exportWith("No")).polygon).toBeUndefined();
    // no polygon on this map: no such question, nothing sent
    act(() => useApp.getState().setMapPolygon(null));
    expect((await exportWith("Yes")).polygon).toBeUndefined();
    expect(vi.mocked(askParams).mock.calls.at(-1)![1].some((f) => f.key === "polygon")).toBe(false);
  });

  it("⤓ PNG of the screen strokes the polygon outline on a copy of the canvas only when the dialog says Yes (the real stage)", async () => {
    render(<MapStage />);
    await waitFor(() => expect(useApp.getState().status).toMatch(/offline grid/));
    act(() => useApp.getState().setMapPolygon({ space: "map", axes: ["X", "Y"], points: [[0.5, 0.5], [2.5, 0.5], [0.5, 2.5]] }));
    const strokes: { style: string; width: number }[] = [];
    const lines: number[] = [];
    const style = { strokeStyle: "", lineWidth: 0 };
    const ctx = {
      drawImage: () => undefined, scale: () => undefined, beginPath: () => undefined,
      moveTo: () => lines.push(1), lineTo: () => lines.push(1), stroke: () => strokes.push({ style: style.strokeStyle, width: style.lineWidth }),
      set strokeStyle(v: string) { style.strokeStyle = v; }, set lineWidth(v: number) { style.lineWidth = v; }, set lineJoin(_v: string) {},
    };
    const getContext = vi.spyOn(HTMLCanvasElement.prototype, "getContext").mockReturnValue(ctx as unknown as CanvasRenderingContext2D);
    const exportPng = async (polygon: string) => {
      const saved = new Promise<HTMLCanvasElement>((resolve) => vi.mocked(exportCanvasPng).mockImplementationOnce((canvas) => resolve(canvas)));
      vi.mocked(askParams).mockResolvedValue({ fmt: "screen-png", style: "default", title: "", polygon });
      fireEvent.click(await screen.findByTitle(/^Export map/));
      return saved; // the canvas the PNG saves
    };
    try {
      const plain = await exportPng("No");
      expect(strokes).toEqual([]); // the canvas grab, untouched
      const drawn = await exportPng("Yes");
      expect(drawn).not.toBe(plain); // a copy with the outline on it, never the live canvas
      expect(lines).toHaveLength(4); // three vertices and the closing one
      expect(strokes).toEqual([{ style: "black", width: 3 }, { style: "white", width: 1.5 }]);
    } finally {
      getContext.mockRestore();
    }
  });
});
