import { act, fireEvent, render, renderHook, screen } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";

import { exportFigure } from "../../../lib/api/figures";
import type { DataStruct } from "../../../lib/types";
import { useApp } from "../../../store/useApp";
import FigureOutputControls from "./FigureOutputControls";
import { useFigureBuilder } from "./useFigureBuilder";

vi.mock("../../../lib/api", () => ({ fetchBookData: vi.fn() }));
vi.mock("../../../lib/api/figures", () => ({
  exportFigure: vi.fn().mockResolvedValue(undefined),
  renderFigureHitmap: vi.fn().mockResolvedValue({
    image: "cGln", width: 600, height: 400, elements: [],
    axes: { x0: 0, y0: 0, x1: 600, y1: 400, xlim: [0, 1], ylim: [0, 1], xlog: false, ylog: false },
  }),
}));

const DATA: DataStruct = { time: [0, 1, 2], values: [[1], [2], [3]], labels: ["A"], units: ["u"], metadata: {} };
const NAME = /rasterize dense markers/i;

const controls = (fmt: string, on = false, set = vi.fn()) =>
  render(<FigureOutputControls fmt={fmt} setFmt={vi.fn()} style="default" setStyle={vi.fn()} dpi={300} setDpi={vi.fn()} rasterDense={on} setRasterDense={set} />);

describe("the Rasterize dense markers choice", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    useApp.setState({ datasets: [{ id: "d1", name: "scan.dat", data: DATA }], activeId: "d1", figurePublicationSession: null, status: "" });
  });

  it.each(["svg", "pdf", "eps"])("is off by default and enabled for %s", (fmt) => {
    const set = vi.fn();
    controls(fmt, false, set);
    const box = screen.getByRole("checkbox", { name: NAME }) as HTMLInputElement;
    expect(box.checked).toBe(false);
    expect(box.disabled).toBe(false);
    fireEvent.click(box);
    expect(set).toHaveBeenCalledWith(true);
  });

  it.each(["png", "tiff"])("is disabled with its reason for %s", (fmt) => {
    controls(fmt, true);
    const box = screen.getByRole("checkbox", { name: NAME }) as HTMLInputElement;
    expect(box.disabled).toBe(true);
    expect(box.checked).toBe(false);
    expect(box.closest("label")?.getAttribute("title")).toMatch(/only svg, pdf and eps/i);
  });

  it("reaches the export request only when ticked on a vector format", async () => {
    const { result } = renderHook(() => useFigureBuilder());
    act(() => result.current.setFmt("svg"));
    await act(async () => { await result.current.exportNow(); });
    expect(vi.mocked(exportFigure).mock.calls[0][0].rasterize_dense_markers).toBeUndefined();

    act(() => result.current.setRasterDense(true));
    await act(async () => { await result.current.exportNow(); });
    expect(vi.mocked(exportFigure).mock.calls[1][0].rasterize_dense_markers).toBe(true);

    act(() => result.current.setFmt("png"));
    await act(async () => { await result.current.exportNow(); });
    expect(vi.mocked(exportFigure).mock.calls[2][0].rasterize_dense_markers).toBeUndefined();
  });
});
