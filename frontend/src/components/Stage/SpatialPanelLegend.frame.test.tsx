// An Origin legend that starts inside the plot frame and runs over its edge is drawn moved back inside; one that starts outside stays.
import { render } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";

import SpatialPanelLegend from "./SpatialPanelLegend";

const box = (left: number, top: number, w: number, h: number) => ({ left, top, right: left + w, bottom: top + h, width: w, height: h, x: left, y: top, toJSON() {} }) as DOMRect;

vi.stubGlobal("ResizeObserver", class { observe() {} disconnect() {} });

function mount(legend: DOMRect) {
  const panel = document.createElement("div");
  panel.innerHTML = '<div class="u-over"></div><div class="layer"></div>';
  document.body.appendChild(panel);
  panel.querySelector(".u-over")!.getBoundingClientRect = () => box(0, 0, 200, 50);
  const spy = vi.spyOn(HTMLElement.prototype, "getBoundingClientRect").mockImplementation(function (this: HTMLElement) {
    return this.classList.contains("u-over") ? box(0, 0, 200, 50) : legend;
  });
  const out = render(<SpatialPanelLegend entries={[{ label: "R++", displayIndex: 0 }]} />, { container: panel.querySelector(".layer") as HTMLElement });
  return { el: out.container.querySelector(".qzk-spatial-legend") as HTMLElement, spy };
}

describe("SpatialPanelLegend against its plot frame", () => {
  it("moves back up by the overlap, never past the frame's top", () => {
    const { el, spy } = mount(box(10, 30, 60, 40)); // 20 px under the 50 px frame
    expect(el.style.translate).toBe("0px -23px"); // to the bottom edge less the 3 px pad
    spy.mockRestore();
  });
  it("a legend that starts outside the frame stays", () => {
    const { el, spy } = mount(box(10, 60, 60, 40));
    expect(el.style.translate).toBe("");
    spy.mockRestore();
  });
});
