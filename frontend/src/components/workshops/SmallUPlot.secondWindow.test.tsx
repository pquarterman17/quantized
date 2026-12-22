// A workshop chart in a REAL second window (a desktop window of its own,
// plans/MULTI_WINDOW_PLAN.md step 2): real uPlot, and the window's own
// ResizeObserver resizes it.
import { act, cleanup, render } from "@testing-library/react";
import { JSDOM } from "jsdom";
import { afterEach, describe, expect, it, vi } from "vitest";

// uPlot reads a bare `matchMedia` when it loads; jsdom has none.
vi.hoisted(() => {
  const mm = () => ({ matches: false, addEventListener() {}, removeEventListener() {} });
  Object.assign(globalThis, { matchMedia: (globalThis as { matchMedia?: unknown }).matchMedia ?? mm });
});

import type { PlotPayload } from "../../lib/plotdata";
import SmallUPlot from "./SmallUPlot";

type OtherWin = Window & typeof globalThis;
const PAYLOAD: PlotPayload = { data: [[0, 1, 2], [10, 20, 30]], series: [{ label: "R", unit: "" }], xLabel: "Q", xUnit: "1/A" };

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

describe("SmallUPlot in a second window", () => {
  it("draws into the other document and follows its observer", async () => {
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
    const container = w.document.getElementById("host") as HTMLElement;
    const { unmount } = render(<SmallUPlot payload={PAYLOAD} label="R" height={160} />, { container });
    const host = container.firstElementChild as HTMLElement;
    expect(host.querySelector(".uplot")).not.toBeNull();
    expect(host.querySelector("canvas")?.ownerDocument).toBe(w.document);
    expect(mainRO).not.toHaveBeenCalled();
    const mine = watchers.find((x) => x.els.includes(host));
    expect(mine).toBeDefined();
    Object.defineProperty(host, "clientWidth", { configurable: true, value: 333 });
    await act(async () => {
      mine!.cb([], {} as ResizeObserver);
      await new Promise((r) => setTimeout(r, 0)); // uPlot commits a size in a microtask
    });
    expect(host.querySelector("canvas")?.width).toBe(333); // the plot took the width the other window reported
    unmount();
    expect(mine!.els).toHaveLength(0);
  });
});
