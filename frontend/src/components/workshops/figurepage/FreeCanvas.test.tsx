// The free-placement page: a drag is ONE edit at its release, snapped to the grid lines unless Shift is held; handles resize;
// arrows nudge (one folded run). jsdom has no layout, so the canvas box is given a size.
import { fireEvent, render, screen } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";

import type { PageSlot } from "../../../lib/figurepageActions";
import FreeCanvas from "./FreeCanvas";

const slot = (rect: [number, number, number, number]): PageSlot => ({ source: { kind: "figure", id: "f", name: "Loop" }, label: null, title: null, rect });
const onRect = vi.fn(() => null);
const onSelect = vi.fn();

function mount(slots: PageSlot[], selected: number | null = 0) {
  Object.defineProperty(HTMLElement.prototype, "getBoundingClientRect", {
    configurable: true,
    value: () => ({ left: 0, top: 0, width: 400, height: 200, right: 400, bottom: 200, x: 0, y: 0, toJSON: () => ({}) }),
  });
  return render(<FreeCanvas rows={2} cols={2} slots={slots} labels={slots.map(() => "(a)")} selected={selected} free aspect={2} onSelect={onSelect} onRect={onRect} />);
}
beforeEach(() => vi.clearAllMocks());

describe("FreeCanvas", () => {
  it("moves a panel with one write at the release, snapped to a grid line", () => {
    mount([slot([0.1, 0.1, 0.3, 0.3])]);
    const panel = document.querySelector("[data-free-panel='0']")!;
    fireEvent.pointerDown(panel, { clientX: 100, clientY: 50, pointerId: 1 });
    fireEvent.pointerMove(panel.parentElement!, { clientX: 197, clientY: 50 }); // +0.4925 of the width: left edge .5925, right .8925 -> nothing; 
    fireEvent.pointerMove(panel.parentElement!, { clientX: 258, clientY: 50 }); // +.395: left edge .495 -> grid line .5
    expect(onRect).not.toHaveBeenCalled(); // nothing is written while dragging
    fireEvent.pointerUp(panel.parentElement!);
    expect(onRect).toHaveBeenCalledTimes(1);
    const [i, rect, key] = onRect.mock.calls[0] as unknown as [number, number[], unknown];
    expect(i).toBe(0);
    expect(rect[0]).toBeCloseTo(0.5, 4);
    expect(rect[1]).toBeCloseTo(0.1, 4);
    expect(key).toBeNull();
  });

  it("Shift holds the snap off", () => {
    mount([slot([0.1, 0.1, 0.3, 0.3])]);
    const panel = document.querySelector("[data-free-panel='0']")!;
    fireEvent.pointerDown(panel, { clientX: 100, clientY: 50, pointerId: 1 });
    fireEvent.pointerMove(panel.parentElement!, { clientX: 258, clientY: 50, shiftKey: true });
    fireEvent.pointerUp(panel.parentElement!);
    expect((onRect.mock.calls[0] as unknown as [number, number[]])[1][0]).toBeCloseTo(0.1 + 158 / 400, 4);
  });

  it("a click that moves nothing writes nothing", () => {
    mount([slot([0.1, 0.1, 0.3, 0.3])]);
    const panel = document.querySelector("[data-free-panel='0']")!;
    fireEvent.pointerDown(panel, { clientX: 100, clientY: 50, pointerId: 1 });
    fireEvent.pointerUp(panel.parentElement!);
    expect(onRect).not.toHaveBeenCalled();
    expect(onSelect).toHaveBeenCalledWith(0);
  });

  it("a handle resizes the edges it holds", () => {
    mount([slot([0.1, 0.1, 0.3, 0.3])]);
    const handle = document.querySelector("[data-handle='rb']")!;
    fireEvent.pointerDown(handle, { clientX: 160, clientY: 80, pointerId: 1 });
    fireEvent.pointerMove(handle.closest("[role=group]")!, { clientX: 200, clientY: 100, shiftKey: true }); // +.1 wide, +.1 high
    fireEvent.pointerUp(handle.closest("[role=group]")!);
    const rect = (onRect.mock.calls[0] as unknown as [number, number[]])[1];
    expect(rect[0]).toBeCloseTo(0.1, 4);
    expect(rect[2]).toBeCloseTo(0.4, 4);
    expect(rect[3]).toBeCloseTo(0.4, 4);
  });

  it("arrow keys nudge the picked panel by 1 % (Shift: 5 %), as one folded run", () => {
    mount([slot([0.1, 0.1, 0.3, 0.3])]);
    const panel = document.querySelector("[data-free-panel='0']")!;
    fireEvent.keyDown(panel, { key: "ArrowRight" });
    fireEvent.keyDown(panel, { key: "ArrowDown", shiftKey: true });
    expect(onRect).toHaveBeenNthCalledWith(1, 0, [0.11, 0.1, 0.3, 0.3], "rect-0-nudge");
    expect((onRect.mock.calls[1] as unknown as [number, number[], string])[1][1]).toBeCloseTo(0.15, 9);
    expect(screen.getByRole("group", { name: "Page layout" })).toBeTruthy();
  });

  it("stops a frame at the page's edge instead of refusing the drag", () => {
    mount([slot([0.1, 0.1, 0.3, 0.3])]);
    const panel = document.querySelector("[data-free-panel='0']")!;
    fireEvent.pointerDown(panel, { clientX: 100, clientY: 50, pointerId: 1 });
    fireEvent.pointerMove(panel.parentElement!, { clientX: 0, clientY: 0, shiftKey: true }); // far past the top left
    fireEvent.pointerUp(panel.parentElement!);
    const rect = (onRect.mock.calls[0] as unknown as [number, number[]])[1];
    expect(rect[0]).toBe(0);
    expect(rect[1]).toBe(0);
    expect(rect[2]).toBeCloseTo(0.3, 9);
  });

  it("says why when the page refuses the rect", () => {
    onRect.mockReturnValueOnce("the panel must start on the page" as never);
    mount([slot([0.1, 0.1, 0.3, 0.3])]);
    const panel = document.querySelector("[data-free-panel='0']")!;
    fireEvent.pointerDown(panel, { clientX: 100, clientY: 50, pointerId: 1 });
    fireEvent.pointerMove(panel.parentElement!, { clientX: 150, clientY: 50, shiftKey: true });
    fireEvent.pointerUp(panel.parentElement!);
    expect(screen.getByRole("alert").textContent).toMatch(/Not moved: the panel must start on the page/);
  });

  it("draws only filled slots", () => {
    mount([slot([0.1, 0.1, 0.3, 0.3]), { source: null, label: null, title: null }]);
    expect(document.querySelectorAll("[data-free-panel]")).toHaveLength(1);
  });
});
