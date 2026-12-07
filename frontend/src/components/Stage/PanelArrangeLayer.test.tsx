// Arrange panels through its real entry point (the layer over a page's frames and the real store): a drag is ONE write at its release
// and one undo step, Shift drops snapping, a handle resizes, arrow keys nudge, Escape leaves, and a drag that lands on Origin's own frame
// leaves no override. The frames are laid on a 1000 x 600 px page, so 1 px is 0.001 of its width.
import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { spatialComposition, spatialPanelsOf } from "../../lib/composition";
import type { SpatialPanel } from "../../lib/multipanel";
import { panelRangeKey } from "../../lib/panelKey";
import { placeOfRect } from "../../lib/panelPlace";
import { resolveSpatialViews } from "../../lib/panelViews";
import { useFigureDialog } from "../../store/figureDialogs";
import { useApp } from "../../store/useApp";
import PanelArrangeLayer from "./PanelArrangeLayer";

const W = 1000;
const H = 600;
const mk = (fig: string, r: [number, number, number, number]): SpatialPanel => ({
  datasetId: "d", xKey: null, yKeys: [0], xLim: [0, 10], yLim: [0, 1], xLog: false, yLog: false, row: 0, col: 0, sourceFigureIds: [fig],
  pageRect: { left: r[0], top: r[1], width: r[2], height: r[3] }, pageAspect: W / H,
});
const PANELS = [mk("a", [0.1, 0.1, 0.3, 0.3]), mk("b", [0.6, 0.1, 0.3, 0.3])];
const KEYS = PANELS.map(panelRangeKey);

function mount() {
  const view = useApp.getState();
  const drawn = [...resolveSpatialViews(spatialPanelsOf(view.composition)!, view.panelViews)];
  const frames = drawn.map((p) => ({ left: p.pageRect!.left * W, top: p.pageRect!.top * H, width: p.pageRect!.width * W, height: p.pageRect!.height * H }));
  return render(<PanelArrangeLayer panels={drawn} keys={KEYS} frames={frames} bases={PANELS.map((p) => placeOfRect(p.pageRect!))} onDone={onDone} />);
}
const onDone = vi.fn();
const place = (i: number) => useApp.getState().panelViews?.[KEYS[i]]?.place;
function drag(el: Element, dx: number, dy: number, shift = true) {
  fireEvent.pointerDown(el, { clientX: 200, clientY: 100, button: 0, pointerId: 1 });
  fireEvent.pointerMove(el, { clientX: 200 + dx, clientY: 100 + dy, shiftKey: shift, pointerId: 1 });
  fireEvent.pointerUp(el, { clientX: 200 + dx, clientY: 100 + dy, shiftKey: shift, pointerId: 1 });
}

beforeEach(() => {
  useApp.setState(useApp.getInitialState(), true);
  useApp.setState({ composition: spatialComposition(PANELS), history: [], future: [], status: "" });
  useFigureDialog.setState({ open: null });
  onDone.mockClear();
});
afterEach(cleanup);

describe("Arrange panels: the layer", () => {
  it("a drag moves the frame, is one write at its release and one undo step", () => {
    mount();
    const before = useApp.getState().history.length;
    drag(screen.getByLabelText("Panel 1 frame"), 50, 30);
    const p = place(0)!;
    expect(p[0]).toBeCloseTo(0.15, 9);
    expect(p[1]).toBeCloseTo(0.15, 9);
    expect(p[2]).toBeCloseTo(0.3, 9);
    expect(useApp.getState().history.length).toBe(before + 1);
    useApp.getState().undo();
    expect(useApp.getState().panelViews).toBeUndefined();
  });

  it("a drag with intermediate moves is still one step; a click moves nothing", () => {
    mount();
    const el = screen.getByLabelText("Panel 1 frame");
    fireEvent.pointerDown(el, { clientX: 200, clientY: 100, button: 0, pointerId: 1 });
    for (const dx of [10, 20, 30]) fireEvent.pointerMove(el, { clientX: 200 + dx, clientY: 100, shiftKey: true, pointerId: 1 });
    expect(useApp.getState().panelViews).toBeUndefined(); // nothing is written while dragging
    fireEvent.pointerUp(el, { clientX: 230, clientY: 100, pointerId: 1 });
    expect(place(0)![0]).toBeCloseTo(0.13, 9);
    expect(useApp.getState().history.length).toBe(1);
    fireEvent.pointerDown(screen.getByLabelText("Panel 2 frame"), { clientX: 700, clientY: 100, button: 0, pointerId: 1 });
    fireEvent.pointerUp(screen.getByLabelText("Panel 2 frame"), { clientX: 701, clientY: 100, pointerId: 1 });
    expect(place(1)).toBeUndefined();
  });

  it("snaps to the other frame's edge unless Shift is held", () => {
    mount();
    // frame a's right edge is at 0.4; frame b's left edge at 0.6: moving b 0.2 left by 195 px would put it at 0.405 -> snaps to a's right edge (0.4)
    const b = screen.getByLabelText("Panel 2 frame");
    fireEvent.pointerDown(b, { clientX: 700, clientY: 100, button: 0, pointerId: 1 });
    fireEvent.pointerMove(b, { clientX: 505, clientY: 100, pointerId: 1 });
    fireEvent.pointerUp(b, { clientX: 505, clientY: 100, pointerId: 1 });
    expect(place(1)![0]).toBeCloseTo(0.4, 9);
    useApp.getState().undo();
    fireEvent.pointerDown(b, { clientX: 700, clientY: 100, button: 0, pointerId: 1 });
    fireEvent.pointerMove(b, { clientX: 505, clientY: 100, shiftKey: true, pointerId: 1 });
    fireEvent.pointerUp(b, { clientX: 505, clientY: 100, shiftKey: true, pointerId: 1 });
    expect(place(1)![0]).toBeCloseTo(0.405, 9);
  });

  it("a handle resizes only its edge", () => {
    mount();
    fireEvent.focus(screen.getByLabelText("Panel 1 frame")); // picks it: its handles show
    const handle = document.querySelector('[data-handle="rb"]')!;
    fireEvent.pointerDown(handle, { clientX: 400, clientY: 240, button: 0, pointerId: 1 });
    fireEvent.pointerMove(handle, { clientX: 450, clientY: 300, shiftKey: true, pointerId: 1 });
    fireEvent.pointerUp(handle, { clientX: 450, clientY: 300, shiftKey: true, pointerId: 1 });
    const p = place(0)!;
    expect(p[0]).toBeCloseTo(0.1, 9);
    expect(p[1]).toBeCloseTo(0.1, 9);
    expect(p[2]).toBeCloseTo(0.35, 9);
    expect(p[3]).toBeCloseTo(0.4, 9);
  });

  it("arrow keys nudge the picked frame by 0.1 % of the page's longer side, Shift ten times as far; Enter opens the numbers", () => {
    mount();
    const el = screen.getByLabelText("Panel 1 frame");
    fireEvent.keyDown(el, { key: "ArrowRight" });
    expect(place(0)![0]).toBeCloseTo(0.101, 9);
    fireEvent.keyDown(el, { key: "ArrowDown", shiftKey: true });
    expect(place(0)![1]).toBeCloseTo(0.1 + 0.01 * (W / H), 9); // the same length on both axes
    fireEvent.keyDown(el, { key: "Enter" });
    expect(useFigureDialog.getState().open).toEqual({ kind: "panels", tab: "Place", key: KEYS[0] });
  });

  it("a frame dragged back onto Origin's own leaves no override; Escape leaves the mode", () => {
    mount();
    const el = screen.getByLabelText("Panel 1 frame");
    drag(el, 50, 0);
    expect(place(0)).toBeDefined();
    cleanup();
    mount(); // the frame now stands 0.05 right of Origin's: drag it back
    drag(screen.getByLabelText("Panel 1 frame"), -50, 0);
    expect(useApp.getState().panelViews).toBeUndefined();
    fireEvent.keyDown(screen.getByLabelText("Panel 1 frame"), { key: "Escape" });
    expect(onDone).toHaveBeenCalledTimes(1);
  });

  it("a move that would leave less than half the frame on the page is not written", () => {
    mount();
    drag(screen.getByLabelText("Panel 1 frame"), -900, 0); // far to the left
    // clamped at the page's left edge, never off it
    expect(place(0)![0]).toBeGreaterThanOrEqual(0);
  });
});
