// The plot core in a REAL second window (a separate jsdom window with its own
// classes, its own ResizeObserver and its own pixel ratio): a plot in a desktop
// window of its own (plans/MULTI_WINDOW_PLAN.md step 2). Real uPlot, not a
// mock: the fault is in how uPlot tells its host from a callback.

import { act, render } from "@testing-library/react";
import { JSDOM } from "jsdom";
import { createRef } from "react";
import { afterEach, describe, expect, it, vi } from "vitest";
import type uPlot from "uplot";

import type { PlotPayload } from "../../lib/plotdata";
import PlotViewport, { type PlotViewportProps } from "./PlotViewport";

// uPlot reads a bare `matchMedia` when it loads; jsdom has none.
vi.hoisted(() => {
  const mm = () => ({ matches: false, addEventListener() {}, removeEventListener() {} });
  Object.assign(globalThis, { matchMedia: (globalThis as { matchMedia?: unknown }).matchMedia ?? mm });
});

type OtherWin = Window & typeof globalThis;
const PAYLOAD: PlotPayload = { data: [[0, 1, 2], [10, 20, 30]], series: [{ label: "M", unit: "emu" }], xLabel: "Field", xUnit: "Oe" };

/** A second window whose ResizeObserver records what it watches. */
function secondWindow() {
  const w = new JSDOM("<!doctype html><body><div id=host></div></body>").window as unknown as OtherWin;
  const watchers: { cb: ResizeObserverCallback; els: Element[] }[] = [];
  class RO {
    rec: { cb: ResizeObserverCallback; els: Element[] };
    constructor(cb: ResizeObserverCallback) { this.rec = { cb, els: [] }; watchers.push(this.rec); }
    observe(el: Element): void { this.rec.els.push(el); }
    disconnect(): void { this.rec.els = []; }
  }
  (w as unknown as { ResizeObserver: unknown }).ResizeObserver = RO;
  return { w, watchers, container: w.document.getElementById("host") as HTMLElement };
}

function props(): PlotViewportProps {
  return { displayPayload: PAYLOAD, plotRef: createRef<uPlot | null>(), theme: "light", accent: "blue", peakWizardEdit: null, anchorEdit: null,
    width: 600, height: 400, yScale: "linear", xScale: "linear", tool: "zoom", onReadout: vi.fn() } as unknown as PlotViewportProps;
}

afterEach(() => vi.unstubAllGlobals());

describe("PlotViewport in a second window", () => {
  it("draws its plot into the other document and is resized by that window's observer", () => {
    const { w, watchers, container } = secondWindow();
    const mainRO = vi.fn();
    vi.stubGlobal("ResizeObserver", class { constructor() { mainRO(); } observe(): void {} disconnect(): void {} });
    const p = props();
    const { unmount } = render(<PlotViewport {...p} />, { container });
    const host = container.firstElementChild as HTMLElement;
    expect(host.ownerDocument).toBe(w.document);
    const u = p.plotRef.current as uPlot;
    expect(u).not.toBeNull();
    expect(host.querySelector(".uplot")).not.toBeNull(); // the plot stands in the other window
    expect(u.root.ownerDocument).toBe(w.document);
    // the host is watched by the window that shows it, never by the main page's observer
    expect(mainRO).not.toHaveBeenCalled();
    const mine = watchers.find((x) => x.els.includes(host));
    expect(mine).toBeDefined();
    Object.defineProperties(host, { clientWidth: { configurable: true, value: 720 }, clientHeight: { configurable: true, value: 480 } });
    act(() => mine!.cb([], {} as ResizeObserver));
    expect(u.width).toBe(720);
    unmount();
    expect(mine!.els).toHaveLength(0); // unmounting stops the watch
  });
});
