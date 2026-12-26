import { fireEvent, render } from "@testing-library/react";
import { createRef } from "react";
import { afterEach, describe, expect, it, vi } from "vitest";

import { drawn } from "../../lib/pageLabelNumbers";
import { useApp } from "../../store/useApp";
import LegendResizeHandles from "./LegendResizeHandles";

// finding 4: the stylesheet shifts a legend above its frame; the preview is placed at the measured box, so the shift is off
describe("resizing a legend that stands above its frame", () => {
  afterEach(() => vi.restoreAllMocks());

  it("previews with no transform or margin, and gives them back on cancel", () => {
    vi.spyOn(window, "requestAnimationFrame").mockImplementation((run) => (run(0), 1));
    vi.spyOn(HTMLElement.prototype, "getBoundingClientRect").mockReturnValue({ left: 0, top: 0, width: 300, height: 200 } as DOMRect);
    HTMLElement.prototype.setPointerCapture = vi.fn();
    HTMLElement.prototype.hasPointerCapture = vi.fn(() => false);
    const ref = createRef<HTMLDivElement>();
    const view = render(
      <div>
        <div ref={ref}>
          <LegendResizeHandles boxRef={ref} />
        </div>
      </div>,
    );
    const handle = view.container.querySelector(".qzk-legend-resize-e")!;
    fireEvent.pointerDown(handle, { button: 0, pointerId: 1, clientX: 0, clientY: 0 });
    fireEvent.pointerMove(handle, { pointerId: 1, clientX: 30, clientY: 0 });
    expect(ref.current!.style.transform).toBe("none");
    expect(ref.current!.style.margin).toBe("0px");
    fireEvent.pointerCancel(handle, { pointerId: 1 });
    expect(ref.current!.style.transform).toBe("");
    expect(ref.current!.style.margin).toBe("");
  });

  // the commit took the preview's own place: a box resized onto a number stayed on it
  it("commits a place clear of the plot's numbers", () => {
    vi.spyOn(window, "requestAnimationFrame").mockImplementation(() => 1);
    HTMLElement.prototype.setPointerCapture = vi.fn();
    HTMLElement.prototype.hasPointerCapture = vi.fn(() => false);
    const ref = createRef<HTMLDivElement>();
    const view = render(
      <div>
        <canvas />
        <div ref={ref}>
          <LegendResizeHandles boxRef={ref} />
        </div>
      </div>,
    );
    const box = (left: number, top: number, width: number, height: number) => ({ left, top, width, height, right: left + width, bottom: top + height }) as DOMRect;
    const stage = view.container.firstElementChild as HTMLElement, canvas = stage.querySelector("canvas")!;
    stage.getBoundingClientRect = canvas.getBoundingClientRect = () => box(0, 0, 500, 400);
    ref.current!.getBoundingClientRect = () => box(100, 100, 150, 80);
    drawn.set(canvas, [{ left: 270, top: 130, width: 20, height: 12 }]);
    const handle = view.container.querySelector(".qzk-legend-resize-e")!;
    fireEvent.pointerDown(handle, { button: 0, pointerId: 1, clientX: 250, clientY: 140 });
    fireEvent.pointerMove(handle, { pointerId: 1, clientX: 310, clientY: 140 }); // 210 wide: over the number
    fireEvent.pointerUp(handle, { pointerId: 1 });
    const { legendXY, legendSize } = useApp.getState();
    const left = legendXY![0] * 500 - legendXY![2]! * 210, top = legendXY![1] * 400 - legendXY![3]! * 80;
    expect(legendSize).toEqual([210, 80]);
    expect(left + 210 <= 270 || left >= 290 || top + 80 <= 130 || top >= 142).toBe(true);
    useApp.setState({ legendXY: null, legendSize: null });
  });
});
