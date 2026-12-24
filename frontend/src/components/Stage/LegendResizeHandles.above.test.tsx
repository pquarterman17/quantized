import { fireEvent, render } from "@testing-library/react";
import { createRef } from "react";
import { afterEach, describe, expect, it, vi } from "vitest";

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
});
