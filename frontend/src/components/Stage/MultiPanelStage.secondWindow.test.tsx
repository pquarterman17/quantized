// A stack of panels in a REAL second window (a separate jsdom window with its
// own ResizeObserver), the situation of a desktop window of its own
// (plans/MULTI_WINDOW_PLAN.md step 2). A ResizeObserver made by the main page
// never reports for an element of the other window, so the panels would keep
// the size they were built at. The uPlot constructor is a recorder, as in the
// sibling MultiPanelStage tests; the observer is what is under test.
import { act, cleanup, render, waitFor } from "@testing-library/react";
import { JSDOM } from "jsdom";
import { afterEach, describe, expect, it, vi } from "vitest";

import type { DataStruct } from "../../lib/types";
import { useApp } from "../../store/useApp";
import MultiPanelStage from "./MultiPanelStage";

const { sizes, live, MockUPlot } = vi.hoisted(() => {
  const sizes: { width: number; height: number }[] = [];
  const live = new Set<object>(); // plots built and not destroyed: a rebuild swaps them, it adds none
  class MockUPlot {
    constructor() { live.add(this); }
    scales = { x: { min: 0, max: 1 } };
    destroy(): void { live.delete(this); }
    setSize(s: { width: number; height: number }): void { sizes.push(s); }
    setScale(): void {}
  }
  return { sizes, live, MockUPlot };
});
vi.mock("uplot", () => ({ default: MockUPlot }));

type OtherWin = Window & typeof globalThis;
const DATA: DataStruct = { time: [1, 2, 3], values: [[1, 4], [2, 5], [3, 6]], labels: ["a", "b"], units: ["", ""], metadata: {} };

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
  sizes.length = 0;
  live.clear();
  useApp.setState({ stackMode: false });
});

describe("MultiPanelStage in a second window", () => {
  it("is resized by the observer of the window that shows it", async () => {
    const w = new JSDOM("<!doctype html><body><div id=host></div></body>").window as unknown as OtherWin;
    const watchers: { cb: ResizeObserverCallback; els: Element[] }[] = [];
    (w as unknown as { ResizeObserver: unknown }).ResizeObserver = class {
      rec: { cb: ResizeObserverCallback; els: Element[] };
      constructor(cb: ResizeObserverCallback) { this.rec = { cb, els: [] }; watchers.push(this.rec); }
      observe(el: Element): void { this.rec.els.push(el); }
      disconnect(): void { this.rec.els = []; }
    };
    const mainRO = vi.fn();
    vi.stubGlobal("ResizeObserver", class { constructor() { mainRO(); } observe(): void {} disconnect(): void {} });
    useApp.setState({
      datasets: [{ id: "d1", name: "x.dat", data: DATA }], activeId: "d1", xKey: null, yKeys: [0, 1], y2Keys: null, seriesOrder: null,
      hiddenChannels: [], composition: null, facetKey: null, groupKey: null, seriesStyles: {}, seriesLabels: {}, plotWindows: [],
      focusedWindowId: null, polarMode: false, statMode: false, stackMode: true, errKeys: {},
    });
    const container = w.document.getElementById("host") as HTMLElement;
    render(<MultiPanelStage composition={null} />, { container });
    await waitFor(() => expect(live.size).toBe(2)); // one plot per panel
    expect(mainRO).not.toHaveBeenCalled();
    const watched = watchers.flatMap((x) => x.els);
    for (const el of watched) expect(el.ownerDocument).toBe(w.document); // every watch is of the other window's elements
    for (const el of watched) Object.defineProperties(el, { clientWidth: { configurable: true, value: 640 }, clientHeight: { configurable: true, value: 420 } });
    sizes.length = 0;
    act(() => watchers.forEach((x) => x.cb([], {} as ResizeObserver)));
    expect(sizes.length).toBeGreaterThan(0);
  });
});
