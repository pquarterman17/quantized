// A dragged legend can stand in the plot frame or in the margin round it.

import { beforeEach, describe, expect, it, vi } from "vitest";

import { dragLegend, legendPlaceAt, nudgeLegend } from "./legendMove";
import { useApp } from "./useApp";

const rect = (left: number, top: number, width: number, height: number) => () => ({ left, top, width, height, right: left + width, bottom: top + height }) as DOMRect;

/** An 800 x 500 stage, its plot frame at (50, 40) 600 x 400, and a 100 x 50 legend at `(left, top)`. */
function stage(left: number, top: number, tools = false) {
  const el = document.createElement("div");
  el.innerHTML = `<div class="u-over"></div><div class="qzk-legend"></div>${tools ? '<div class="qzk-float-tools"></div>' : ""}`;
  el.getBoundingClientRect = rect(0, 0, 800, 500);
  el.querySelector(".u-over")!.getBoundingClientRect = rect(50, 40, 600, 400);
  const box = el.querySelector<HTMLElement>(".qzk-legend")!;
  box.getBoundingClientRect = rect(left, top, 100, 50);
  return box;
}

beforeEach(() => useApp.setState({ legendPos: "ne", legendXY: null, legendFrameXY: null, history: [], future: [] }));

describe("legendPlaceAt", () => {
  it("keeps a legend saved in the margin there when it is nudged by a few px", () => {
    useApp.setState({ legendXY: [0.88, 0.1] });
    expect(legendPlaceAt(stage(704, 50), 699, 50)?.patch).toEqual({ legendPos: "ne", legendXY: [799 / 800, 0.1, 1, 0], legendFrameXY: null }); // margin: a hand placement (lib/legendHand), right edge pinned
  });

  it("goes to the margin when pushed well past the frame, and snaps to the corner when only just past it", () => {
    expect(legendPlaceAt(stage(300, 200), 690, 200)?.patch.legendXY).toEqual([790 / 800, 0.4, 1, 0]);
    expect(legendPlaceAt(stage(300, 200), 560, 395)?.patch).toEqual({ legendPos: "se", legendXY: null, legendFrameXY: null });
  });

  it("Shift+arrow out of a corner leaves the frame", () => {
    nudgeLegend(stage(542, 200), 16, 0);
    expect(useApp.getState().legendXY).toEqual([658 / 800, 0.4, 1, 0]);
  });

  it("previews a north corner below the floating toolbar", () => {
    expect(legendPlaceAt(stage(300, 200, true), 545, 46)?.rect.top).toBe(72);
    expect(legendPlaceAt(stage(300, 200), 545, 46)?.rect.top).toBe(48);
  });
});

describe("a drag that changes the layout under the box", () => {
  it("still ends where the pointer let go, after a single move", () => {
    vi.useFakeTimers();
    // A narrow box in the outside column of a 600 px frame; free, it is wider and the frame is 700 px.
    const box = stage(660, 40);
    const el = box.parentElement!;
    const free = () => !!(useApp.getState().legendXY || useApp.getState().legendFrameXY);
    el.querySelector(".u-over")!.getBoundingClientRect = () => rect(50, 40, free() ? 700 : 600, 400)();
    box.getBoundingClientRect = () => rect(660, 40, free() ? 140 : 90, 50)();
    dragLegend({ x: 665, y: 45 }, box);
    document.dispatchEvent(new MouseEvent("mousemove", { clientX: 305, clientY: 205 }));
    document.dispatchEvent(new MouseEvent("mouseup"));
    vi.advanceTimersByTime(500);
    // one stored form for a place set by hand, inside the frame too: where the pointer let go
    expect(useApp.getState().legendXY).toEqual([300 / 800, 200 / 500, 0, 0]);
    expect(useApp.getState().legendFrameXY).toBeNull();
    vi.useRealTimers();
  });

  it("settles a nudge and a release against the layout of the moment", () => {
    vi.useFakeTimers();
    const box = stage(300, 200);
    let width = 100;
    box.getBoundingClientRect = () => rect(300, 200, width, 50)();
    nudgeLegend(box, 16, 0);
    width = 300; // the box re-flows once it is free: it then hangs by its right edge
    vi.advanceTimersByTime(500);
    expect(useApp.getState().legendXY).toEqual([616 / 800, 200 / 500, 1, 0]);
    vi.useRealTimers();
  });

  it("does not place the box again once it was undone or reset", () => {
    vi.useFakeTimers();
    const box = stage(300, 200);
    nudgeLegend(box, 16, 0);
    useApp.setState({ legendXY: null });
    vi.advanceTimersByTime(500);
    expect(useApp.getState().legendXY).toBeNull();
    vi.useRealTimers();
  });

  it("leaves the corner setting alone for a free place", () => {
    useApp.setState({ legendPos: "sw" });
    expect(legendPlaceAt(stage(300, 200), 300, 200)?.patch.legendPos).toBe("sw");
    expect(legendPlaceAt(stage(300, 200), 690, 200)?.patch.legendPos).toBe("sw");
  });
});
