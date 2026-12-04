// Gap audit 2 #8: a double-click on a curve opens its Plot Details; one on
// empty plot area re-fits the view (what uPlot's double-click did before), and
// the click never reaches uPlot's own re-fit first.

import { renderHook, waitFor } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type uPlot from "uplot";

import { useFigureDialog } from "../../store/figureDialogs";
import { useApp } from "../../store/useApp";
import { plotDoubleClick } from "./curveDoubleClick";
import { CURVE_PICK_PX, pickAt } from "./plotPick";
import { usePlotStageActions } from "./usePlotStageActions";

// Plot rect [100,100]→[500,400]; posToVal / valToPos are identity, so a
// click at client (300, 250) probes row 2 (x = 200) at local y = 150.
function fakePlot(over: HTMLElement | null = null): uPlot {
  return {
    over: over ?? { getBoundingClientRect: () => ({ left: 100, top: 100, right: 500, bottom: 400 }) },
    data: [[0, 100, 200, 300], [10, 20, 150, 40], [10, 20, 300, 40]],
    series: [{}, { scale: "y" }, { scale: "y" }],
    scales: { x: {}, y: {} },
    posToVal: (px: number) => px,
    valToPos: (v: number) => v,
  } as unknown as uPlot;
}

beforeEach(() => useFigureDialog.setState({ open: null }));

describe("plotDoubleClick", () => {
  it("on a curve opens Plot Details for that curve's channel", () => {
    const reset = vi.fn();
    plotDoubleClick(fakePlot(), 300, 250, [4, 7], reset);
    expect(useFigureDialog.getState().open).toEqual({ kind: "plotDetails", channel: 4 });
    expect(reset).not.toHaveBeenCalled();
  });

  describe("a shaded region", () => {
    const rect = { left: 100, top: 100, right: 500, bottom: 400, width: 400, height: 300 };
    const plot = () => ({ ...fakePlot(), over: { getBoundingClientRect: () => rect } }) as unknown as uPlot;
    const shades = [
      { id: "wide", x1: 0, x2: 400, y1: 0, y2: 300, fill: "#336699" },
      { id: "top", x1: 100, x2: 200, y1: 0, y2: 100, fill: "#993333" },
    ];
    beforeEach(() => useApp.setState({ regionShades: shades }));

    it("opens its popup where it lies, the topmost one first, and where nothing else is", () => {
      const reset = vi.fn();
      plotDoubleClick(plot(), 350, 350, [], reset); // local (250, 250): only the wide one
      expect(useFigureDialog.getState().open).toEqual({ kind: "regionShade", id: "wide" });
      plotDoubleClick(plot(), 250, 150, [], reset); // local (150, 50): both, the later is on top
      expect(useFigureDialog.getState().open).toEqual({ kind: "regionShade", id: "top" });
      expect(reset).not.toHaveBeenCalled();
    });
    it("a curve under the shade still opens Plot Details, and the empty area outside every shade re-fits the view", () => {
      const reset = vi.fn();
      plotDoubleClick(plot(), 300, 250, [4, 7], reset);
      expect(useFigureDialog.getState().open).toEqual({ kind: "plotDetails", channel: 4 });
      useFigureDialog.setState({ open: null });
      useApp.setState({ regionShades: [shades[1]!] });
      plotDoubleClick(plot(), 450, 380, [4, 7], reset);
      expect(useFigureDialog.getState().open).toBeNull();
      expect(reset).toHaveBeenCalledOnce();
    });
    it("a plot nobody shaded re-fits the view as before", () => {
      useApp.setState({ regionShades: [] });
      const reset = vi.fn();
      plotDoubleClick(plot(), 350, 350, [], reset);
      expect(reset).toHaveBeenCalledOnce();
    });
  });

  it("on empty plot area re-fits the view", () => {
    const reset = vi.fn();
    plotDoubleClick(fakePlot(), 300, 330, [4, 7], reset); // local y 230: 80 px from either curve
    expect(useFigureDialog.getState().open).toBeNull();
    expect(reset).toHaveBeenCalledOnce();
  });

  // Pass 30 U1: a click on the line BETWEEN two sparse markers reset the view (the old test probed the height at the
  // nearest data row, 150 px from this steep segment) while the single click did select the curve.
  it("on the line between two markers opens Plot Details, as the single click selects it", () => {
    const u = {
      over: { getBoundingClientRect: () => ({ left: 100, top: 100, right: 500, bottom: 400 }), contains: () => true },
      data: [[0, 400], [0, 300]],
      series: [{}, { scale: "y" }],
      scales: { x: {}, y: {} },
      posToVal: (px: number) => px,
      valToPos: (v: number) => v,
    } as unknown as uPlot;
    const reset = vi.fn();
    // local (200, 150) is the middle of the segment, 175 px from either marker
    expect(pickAt(u, document.body.appendChild(document.createElement("i")), 300, 250, [4], false)).toEqual({ kind: "series", channel: 4 });
    plotDoubleClick(u, 300, 250, [4], reset);
    expect(useFigureDialog.getState().open).toEqual({ kind: "plotDetails", channel: 4 });
    expect(reset).not.toHaveBeenCalled();
    // the same tolerance on both sides: just past it on the segment's normal, empty plot area re-fits
    useFigureDialog.setState({ open: null });
    plotDoubleClick(u, 300, 250 + CURVE_PICK_PX * 1.5 * Math.SQRT2 + 10, [4], reset);
    expect(useFigureDialog.getState().open).toBeNull();
    expect(reset).toHaveBeenCalledOnce();
  });

  it("ignores a hidden curve", () => {
    const u = fakePlot();
    (u.series[1] as { show?: boolean }).show = false;
    const reset = vi.fn();
    plotDoubleClick(u, 300, 250, [4, 7], reset);
    expect(reset).toHaveBeenCalledOnce();
  });
});

describe("the Stage's double-click", () => {
  let over: HTMLDivElement;
  beforeEach(() => {
    over = document.createElement("div");
    over.getBoundingClientRect = () => ({ left: 100, top: 100, right: 500, bottom: 400 }) as DOMRect;
    document.body.appendChild(over);
  });
  afterEach(() => over.remove());

  it("is held back from uPlot's own re-fit and opens Plot Details on a curve", async () => {
    const uplotRefit = vi.fn(); // uPlot binds its dblclick re-fit on `u.over`
    over.addEventListener("dblclick", uplotRefit);
    const plotRef = { current: fakePlot(over) };
    renderHook(() => usePlotStageActions(plotRef, null, null, undefined, [4, 7]));
    over.dispatchEvent(new MouseEvent("dblclick", { bubbles: true, clientX: 300, clientY: 250 }));
    expect(uplotRefit).not.toHaveBeenCalled();
    await waitFor(() => expect(useFigureDialog.getState().open).toEqual({ kind: "plotDetails", channel: 4 }));
  });

  it("leaves a double-click outside the plot area (an axis) alone", () => {
    const outside = vi.fn();
    const axis = document.createElement("div");
    axis.addEventListener("dblclick", outside);
    document.body.appendChild(axis);
    renderHook(() => usePlotStageActions({ current: fakePlot(over) }, null, null, undefined, [4]));
    axis.dispatchEvent(new MouseEvent("dblclick", { bubbles: true }));
    expect(outside).toHaveBeenCalledOnce();
    axis.remove();
  });
});
