// Pass 33 (lane U2): the legend of an applied Origin page is static (read-only rows). A user grabs its TEXT to move it; only the
// few pixels of frame moved it, so a drag from a label did nothing. A drag from a row of a static legend now moves the box; a press
// with no travel stays a click, the click that ends a drag is swallowed, and a live legend keeps its rows for channel drag-and-drop.

import { fireEvent, render, screen } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import type { PlotSeriesSpec } from "../../lib/plotdata";
import { useApp } from "../../store/useApp";
import PlotLegend from "./PlotLegend";

const series: PlotSeriesSpec[] = [
  { label: "Alpha", unit: "" },
  { label: "Beta", unit: "" },
];

const rect = (left: number, top: number, width: number, height: number) =>
  ({ left, top, width, height, right: left + width, bottom: top + height, x: left, y: top, toJSON: () => "" }) as DOMRect;

beforeEach(() => {
  vi.stubGlobal("requestAnimationFrame", (cb: FrameRequestCallback) => { cb(0); return 0; }); // jsdom paints nothing
  useApp.setState({
    hiddenChannels: [], seriesLabels: {}, y2Keys: null, legendPos: "ne", legendXY: null, legendSize: null, legendFrameXY: null,
    legendStatic: true, legendTitle: null, plotTool: "pointer", history: [],
  });
});

afterEach(async () => {
  vi.unstubAllGlobals();
  await new Promise((done) => setTimeout(done, 0)); // the swallow listener of a finished drag removes itself on the next tick
});

function setup() {
  const { container } = render(<PlotLegend series={series} plotted={[0, 1]} hidden={[false, false]} />);
  vi.spyOn(container, "getBoundingClientRect").mockReturnValue(rect(0, 0, 200, 100));
  const box = container.querySelector(".qzk-legend") as HTMLElement;
  vi.spyOn(box, "getBoundingClientRect").mockReturnValue(rect(40, 30, 60, 40));
  return screen.getByText("Alpha");
}

describe("a static legend moves from a row's text", () => {
  it("a drag that starts on a label moves the box by the pointer's travel and is one undo step", () => {
    const label = setup();
    fireEvent.mouseDown(label, { clientX: 70, clientY: 50, button: 0 });
    fireEvent.mouseMove(document, { clientX: 110, clientY: 80 });
    fireEvent.mouseUp(document, { clientX: 110, clientY: 80 });
    expect(useApp.getState().legendXY).toEqual([0.4, 0.6]);
    expect(useApp.getState().history).toHaveLength(1);
  });

  it("a press without travel moves nothing and leaves the click alone", () => {
    const label = setup();
    const click = vi.fn();
    label.closest(".it")!.addEventListener("click", click);
    fireEvent.mouseDown(label, { clientX: 70, clientY: 50, button: 0 });
    fireEvent.mouseUp(document, { clientX: 70, clientY: 50 });
    fireEvent.click(label);
    expect(useApp.getState().legendXY).toBeNull();
    expect(useApp.getState().history).toHaveLength(0);
    expect(click).toHaveBeenCalledTimes(1);
  });

  it("the click that ends a drag is swallowed (it must not select or toggle a row)", () => {
    const label = setup();
    const click = vi.fn();
    label.closest(".it")!.addEventListener("click", click);
    fireEvent.mouseDown(label, { clientX: 70, clientY: 50, button: 0 });
    fireEvent.mouseMove(document, { clientX: 110, clientY: 80 });
    fireEvent.mouseUp(document, { clientX: 110, clientY: 80 });
    fireEvent.click(label);
    expect(click).not.toHaveBeenCalled();
  });

  it("negative control: a live legend keeps its rows for the channel drag (no box move from a label)", () => {
    useApp.setState({ legendStatic: false });
    const label = setup();
    fireEvent.mouseDown(label, { clientX: 70, clientY: 50, button: 0 });
    fireEvent.mouseMove(document, { clientX: 110, clientY: 80 });
    fireEvent.mouseUp(document, { clientX: 110, clientY: 80 });
    expect(useApp.getState().legendXY).toBeNull();
  });

  it("another tool never starts the drag", () => {
    useApp.setState({ plotTool: "zoom" });
    const label = setup();
    fireEvent.mouseDown(label, { clientX: 70, clientY: 50, button: 0 });
    fireEvent.mouseMove(document, { clientX: 110, clientY: 80 });
    expect(useApp.getState().legendXY).toBeNull();
  });
});
