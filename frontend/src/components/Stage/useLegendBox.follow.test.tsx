// Dragging a legend out of its column or corner re-lays the plot out: the frame and the box change AFTER the first placement was
// worked out from them. The box must still end up where the pointer holds it, also when the drag was one move and let go.

import { fireEvent, render } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { useApp } from "../../store/useApp";
import PlotLegend from "./PlotLegend";

const rect = (left: number, top: number, width: number, height: number) =>
  ({ left, top, width, height, right: left + width, bottom: top + height, x: left, y: top, toJSON: () => "" }) as DOMRect;

beforeEach(() => {
  vi.useFakeTimers();
  useApp.setState({
    hiddenChannels: [], seriesLabels: {}, y2Keys: null, legendPos: "out", legendXY: null, legendSize: null, legendFrameXY: null,
    legendStatic: false, legendTitle: null, plotTool: "pointer", history: [],
  });
});

afterEach(() => {
  vi.useRealTimers();
  vi.restoreAllMocks();
});

describe("a drag that changes the layout under the box", () => {
  it("still leaves the box's corner under the pointer, after one move and mouse-up", () => {
    const { container } = render(<PlotLegend series={[{ label: "Alpha", unit: "" }]} plotted={[0]} hidden={[false]} />);
    vi.spyOn(container, "getBoundingClientRect").mockReturnValue(rect(0, 0, 1000, 600));
    // The plot as it is laid out now: a narrow frame and a narrow box while the legend has its own column, wider once free.
    const layout = () => (useApp.getState().legendXY ? { frame: 800, w: 260, h: 300 } : { frame: 600, w: 190, h: 340 });
    const box = container.querySelector(".qzk-legend") as HTMLElement;
    const measure = () => {
      const { frame, w, h } = layout();
      container.style.setProperty("--qz-frame-width", `${frame}px`);
      container.style.setProperty("--qz-frame-height", "500px");
      const xy = useApp.getState().legendXY;
      if (!xy) return rect(700, 100, w, h);
      const [x, y, px = 0, py = 0] = xy;
      return rect(x * frame - px * w, y * 500 - py * h, w, h);
    };
    vi.spyOn(box, "getBoundingClientRect").mockImplementation(measure);
    measure();

    fireEvent.mouseDown(box, { clientX: 710, clientY: 110, button: 0 });
    fireEvent.mouseMove(document, { clientX: 570, clientY: 130 });
    fireEvent.mouseUp(document, { clientX: 570, clientY: 130 });
    vi.advanceTimersByTime(500);

    const at = box.getBoundingClientRect();
    expect([at.left, at.top]).toEqual([expect.closeTo(560, 0), expect.closeTo(120, 0)]);
  });
});
