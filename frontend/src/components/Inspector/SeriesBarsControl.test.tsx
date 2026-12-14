import { fireEvent, render, screen } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";

import SeriesBarsControl from "./SeriesBarsControl";

describe("SeriesBarsControl", () => {
  it("turns bars on (horizontal) and off through the style patch", () => {
    const set = vi.fn();
    const { rerender } = render(<SeriesBarsControl channel={2} style={{}} setSeriesStyle={set} />);
    fireEvent.change(screen.getByLabelText("Bars"), { target: { value: "horizontal" } });
    expect(set).toHaveBeenCalledWith(2, { bars: "horizontal", marker: false, fill: undefined });
    rerender(<SeriesBarsControl channel={2} style={{ bars: true }} setSeriesStyle={set} />);
    expect((screen.getByLabelText("Bars") as HTMLSelectElement).value).toBe("vertical");
    fireEvent.change(screen.getByLabelText("Bars"), { target: { value: "none" } });
    expect(set).toHaveBeenLastCalledWith(2, { bars: undefined, float: undefined });
  });
});

describe("SeriesBarsControl second bar curve", () => {
  it("stands beside the first bar curve on its axis instead of hiding it", async () => {
    const { useApp } = await import("../../store/useApp");
    useApp.setState({ seriesStyles: { 0: { bars: true } }, y2Keys: null });
    const set = vi.fn();
    render(<SeriesBarsControl channel={1} style={{}} setSeriesStyle={set} />);
    fireEvent.change(screen.getByLabelText("Bars"), { target: { value: "vertical" } });
    expect(set).toHaveBeenCalledWith(0, { barSide: true });
    expect(set).toHaveBeenLastCalledWith(1, { bars: true, marker: false, fill: undefined, barSide: true });
    useApp.setState({ seriesStyles: {} });
  });
  it("a first bar curve is a plain bar", async () => {
    const { useApp } = await import("../../store/useApp");
    useApp.setState({ seriesStyles: {}, y2Keys: null });
    const set = vi.fn();
    render(<SeriesBarsControl channel={1} style={{}} setSeriesStyle={set} />);
    fireEvent.change(screen.getByLabelText("Bars"), { target: { value: "vertical" } });
    expect(set).toHaveBeenCalledTimes(1);
    expect(set).toHaveBeenCalledWith(1, { bars: true, marker: false, fill: undefined });
  });
});
