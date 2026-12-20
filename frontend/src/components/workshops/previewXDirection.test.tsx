// S18/S19 leftover 1: a small preview draws X the way the source sheet does. An infrared sheet is drawn high to low
// (`metadata.x_reversed`) with its own X name, and its previews (signal processing, resample, library thumbnail, the
// waterfall export) used to run low to high with an "x" title.

import { act, render, renderHook } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";

import type { DataStruct } from "../../lib/types";
import { useApp } from "../../store/useApp";
import Sparkline from "../Library/Sparkline";
import ResamplePreviewPlot from "./resample/ResamplePreviewPlot";
import SignalPreview from "./signalprocessing/SignalPreview";
import { useWaterfall } from "./waterfall/useWaterfall";

vi.mock("../../lib/download", () => ({ saveBlob: vi.fn() }));
vi.mock("../../lib/api", () => ({ fetchBookData: vi.fn() }));

// A band near the high-wavenumber end: x 500..3500, peak at 3000.
const xs = [500, 1000, 1500, 2000, 2500, 3000, 3500];
const ys = [0, 0, 0, 0, 0, 10, 0];
const mk = (meta: Record<string, unknown>): DataStruct => ({
  time: xs,
  values: ys.map((y) => [y]),
  labels: ["Absorbance"],
  units: ["AU"],
  metadata: meta,
});
const IR = { x_reversed: true, x_column_name: "Wavenumber", x_column_unit: "cm-1" };

/** The x pixel of the peak (value 10) in a polyline/path list of "x,y" pairs, as a share of the width. */
function peakX(points: string[], width: number): number {
  const pairs = points.map((p) => p.split(",").map(Number));
  const top = pairs.reduce((a, b) => (b[1] < a[1] ? b : a));
  return top[0] / width;
}

describe("signal processing preview", () => {
  it("draws an infrared sheet high to low and names its X", () => {
    const { container, getByTestId } = render(<SignalPreview source={mk(IR)} result={mk(IR)} channel={0} />);
    const pts = (container.querySelector("polyline")!.getAttribute("points") ?? "").split(" ");
    expect(peakX(pts, 460)).toBeLessThan(0.2); // 3000 of 500..3500 sits near the LEFT when reversed
    expect(getByTestId("signal-preview-x").textContent).toContain("Wavenumber (cm⁻¹)");
    expect(getByTestId("signal-preview-x").textContent).toContain("high to low");
  });

  it("keeps an ordinary sheet low to high", () => {
    const { container, queryByTestId } = render(<SignalPreview source={mk({})} result={null} channel={0} />);
    const pts = (container.querySelector("polyline")!.getAttribute("points") ?? "").split(" ");
    expect(peakX(pts, 460)).toBeGreaterThan(0.8);
    expect(queryByTestId("signal-preview-x")).toBeNull();
  });
});

describe("resample preview", () => {
  it("follows the source's direction", () => {
    const { getByTestId, rerender } = render(<ResamplePreviewPlot source={mk(IR)} result={mk(IR)} channel={0} />);
    const line = () => (getByTestId("resample-preview-plot").querySelector("polyline")!.getAttribute("points") ?? "").split(" ");
    expect(peakX(line(), 300)).toBeLessThan(0.2);
    rerender(<ResamplePreviewPlot source={mk({})} result={mk({})} channel={0} />);
    expect(peakX(line(), 300)).toBeGreaterThan(0.8);
  });
});

describe("library thumbnail", () => {
  it("draws an infrared sheet high to low", () => {
    const peak = (meta: Record<string, unknown>) => {
      const { container } = render(<Sparkline data={mk(meta)} />);
      const d = container.querySelector("path")!.getAttribute("d") ?? "";
      return peakX(d.replace("M", "").split("L").map((s) => s.trim()), 180);
    };
    expect(peak(IR)).toBeLessThan(0.2);
    expect(peak({})).toBeGreaterThan(0.8);
  });
});

describe("waterfall export preview", () => {
  beforeEach(() => {
    useApp.setState({ activeId: "a", selectedIds: ["a", "b"], status: "" });
  });
  it("carries the sheets' X name and direction, and not when they disagree", () => {
    act(() => {
      useApp.setState({
        datasets: [
          { id: "a", name: "a.jdx", data: mk(IR) },
          { id: "b", name: "b.jdx", data: mk(IR) },
        ],
      });
    });
    const { result } = renderHook(() => useWaterfall());
    expect(result.current.xReversed).toBe(true);
    expect(result.current.xLabel).toBe("Wavenumber (cm⁻¹)");
    act(() => {
      useApp.setState({
        datasets: [
          { id: "a", name: "a.jdx", data: mk(IR) },
          { id: "b", name: "b.dat", data: mk({}) },
        ],
      });
    });
    expect(result.current.xReversed).toBe(false);
  });
});
