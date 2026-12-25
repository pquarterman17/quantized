import { fireEvent, render, screen, within } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";

import HistogramStrip from "./HistogramStrip";
import type { HistBins } from "./useDistribution";

const HIST: HistBins = { counts: [2, 4, 1], centers: [15, 35, 55], edges: [10, 30, 50, 70] };

const bars = (container: HTMLElement) => container.querySelectorAll(".qzk-hist-bar");

describe("HistogramStrip", () => {
  it("makes room for a fitted curve that rises above the tallest bar, instead of cutting it flat", () => {
    // 7 values in bins 20 wide: a density of 0.04 is an expected count of 5.6, above the tallest bar (4)
    const curve = { x: [10, 40, 70], y: [0, 0.04, 0] };
    const { container } = render(<HistogramStrip hist={HIST} fitCurve={curve} brushedBins={null} onBrush={vi.fn()} />);
    const ys = container.querySelector("polyline")!.getAttribute("points")!.split(" ").map((p) => Number(p.split(",")[1]));
    expect(ys[1]).toBeCloseTo(0, 2); // the peak touches the top
    expect(parseFloat((bars(container)[1] as HTMLElement).style.height)).toBeCloseTo((4 / (0.04 * 7 * 20)) * 100, 2);
  });

  it("renders one bar per count with a count-bearing title", () => {
    const { container } = render(
      <HistogramStrip hist={HIST} fitCurve={null} brushedBins={null} onBrush={vi.fn()} />,
    );
    const b = bars(container);
    expect(b).toHaveLength(3);
    expect(b[0]).toHaveAttribute("title", expect.stringContaining(": 2"));
  });

  it("a plain click (mousedown+mouseup, no drag) brushes that single bin", () => {
    const onBrush = vi.fn();
    const { container } = render(
      <HistogramStrip hist={HIST} fitCurve={null} brushedBins={null} onBrush={onBrush} />,
    );
    const b = bars(container);
    fireEvent.mouseDown(b[1]);
    fireEvent.mouseUp(window);
    expect(onBrush).toHaveBeenCalledWith(1, 1, false);
  });

  it("dragging across bars brushes the spanned range on release", () => {
    const onBrush = vi.fn();
    const { container } = render(
      <HistogramStrip hist={HIST} fitCurve={null} brushedBins={null} onBrush={onBrush} />,
    );
    const b = bars(container);
    fireEvent.mouseDown(b[0]);
    fireEvent.mouseEnter(b[1]);
    fireEvent.mouseEnter(b[2]);
    fireEvent.mouseUp(window);
    expect(onBrush).toHaveBeenCalledWith(0, 2, false);
  });

  it("forwards shiftKey from the release event", () => {
    const onBrush = vi.fn();
    const { container } = render(
      <HistogramStrip hist={HIST} fitCurve={null} brushedBins={null} onBrush={onBrush} />,
    );
    const b = bars(container);
    fireEvent.mouseDown(b[2]);
    fireEvent.mouseUp(window, { shiftKey: true });
    expect(onBrush).toHaveBeenCalledWith(2, 2, true);
  });

  it("highlights bars within the brushed range", () => {
    const { container } = render(
      <HistogramStrip hist={HIST} fitCurve={null} brushedBins={[0, 1]} onBrush={vi.fn()} />,
    );
    const b = bars(container);
    expect((b[0] as HTMLElement).style.background).toBe("var(--accent)");
    expect((b[1] as HTMLElement).style.background).toBe("var(--accent)");
    expect((b[2] as HTMLElement).style.background).not.toBe("var(--accent)");
  });

  it("draws an SVG fit-curve overlay when a fit curve is supplied", () => {
    render(
      <HistogramStrip
        hist={HIST}
        fitCurve={{ x: [10, 40, 70], y: [0.01, 0.02, 0.005] }}
        brushedBins={null}
        onBrush={vi.fn()}
      />,
    );
    expect(screen.getByLabelText("distribution fit overlay")).toBeInTheDocument();
  });

  it("omits the SVG overlay when there is no fit curve", () => {
    render(<HistogramStrip hist={HIST} fitCurve={null} brushedBins={null} onBrush={vi.fn()} />);
    expect(screen.queryByLabelText("distribution fit overlay")).not.toBeInTheDocument();
  });

  it("labels a count axis and a value axis with ticks and titles", () => {
    render(<HistogramStrip hist={HIST} fitCurve={null} brushedBins={null} onBrush={vi.fn()} xTitle="Moment (emu)" />);
    const y = screen.getByRole("group", { name: "count axis" });
    expect(y).toHaveTextContent("Count");
    for (const tick of ["0", "1", "2", "3", "4"]) expect(within(y).getByText(tick)).toBeInTheDocument();
    const x = screen.getByRole("group", { name: "value axis" });
    for (const tick of ["20", "40", "60"]) expect(within(x).getByText(tick)).toBeInTheDocument();
    expect(screen.getByText("Moment (emu)")).toBeInTheDocument();
  });

  it("shows the server's note under the plot", () => {
    render(<HistogramStrip hist={{ ...HIST, note: "10,000 used" }} fitCurve={null} brushedBins={null} onBrush={vi.fn()} />);
    expect(screen.getByText("10,000 used")).toBeInTheDocument();
  });
});
