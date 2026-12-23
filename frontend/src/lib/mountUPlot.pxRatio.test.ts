// One uPlot pixel ratio per plot (scripts/uplotPerWindowRatio.mjs): a plot in a window on a monitor with another scaling is drawn at
// that window's ratio, hit-tests with it, follows a move to another monitor, and does not change the main window's plots.

import { JSDOM } from "jsdom";
import uPlot from "uplot";
import { afterEach, describe, expect, it, vi } from "vitest";

import { followMonitor } from "./followMonitor";
import { mountUPlot } from "./mountUPlot";

vi.hoisted(() => {
  const mm = () => ({ matches: false, addEventListener() {}, removeEventListener() {} });
  Object.assign(globalThis, { matchMedia: (globalThis as { matchMedia?: unknown }).matchMedia ?? mm });
});

type OtherWin = Window & typeof globalThis;
const OPTS: uPlot.Options = { width: 200, height: 120, series: [{}, { stroke: "red" }] };
const DATA: uPlot.AlignedData = [[1, 2, 3], [4, 5, 6]];

/** A second window on a monitor of ratio `r`; `setRatio` moves it to another and fires the `resolution` query's change. */
function windowAt(r: number) {
  const w = new JSDOM("<!doctype html><body><div id=host></div></body>").window as unknown as OtherWin;
  let ratio = r;
  const listeners = new Set<() => void>();
  Object.defineProperty(w, "devicePixelRatio", { get: () => ratio });
  (w as unknown as { matchMedia: unknown }).matchMedia = () => ({
    matches: true,
    addEventListener: (_: string, f: () => void) => void listeners.add(f),
    removeEventListener: (_: string, f: () => void) => void listeners.delete(f),
  });
  const stop = followMonitor(w, w.document); // what the pop-out host does for its window
  return {
    stop,
    host: w.document.getElementById("host") as HTMLElement,
    setRatio(n: number) {
      ratio = n;
      [...listeners].forEach((f) => f());
    },
  };
}
const settle = () => new Promise<void>((r) => queueMicrotask(() => queueMicrotask(r)));
const canvasOf = (u: uPlot) => u.root.querySelector("canvas") as HTMLCanvasElement;

afterEach(() => void (document.body.innerHTML = ""));

describe("one pixel ratio per plot", () => {
  it("draws a plot of a 2x window at 2x while the main window's plots stay at their own ratio", async () => {
    const main = document.body.appendChild(document.createElement("div"));
    const a = mountUPlot(OPTS, DATA, main);
    const win = windowAt(2);
    const b = mountUPlot(OPTS, DATA, win.host);
    const c = mountUPlot(OPTS, DATA, main); // built AFTER the 2x plot: must not inherit its ratio
    await settle();
    const base = window.devicePixelRatio || 1;
    expect(canvasOf(b).width).toBe(200 * 2);
    expect(canvasOf(a).width).toBe(200 * base);
    expect(canvasOf(c).width).toBe(200 * base);
    [a, b, c].forEach((u) => u.destroy());
  });

  it("hit-tests with the window's own ratio", async () => {
    const win = windowAt(2);
    const u = mountUPlot(OPTS, DATA, win.host);
    await settle();
    // a canvas pixel -> css pixels -> value: the ratio is in the middle of it
    const at2 = u.posToVal(u.bbox.left + u.bbox.width / 2, "x", true);
    expect(at2).toBeCloseTo(2, 1);
    u.destroy();
  });

  it("redraws at the new ratio when the window is moved to another monitor, and again when moved back", async () => {
    const win = windowAt(1);
    const u = mountUPlot(OPTS, DATA, win.host);
    await settle();
    expect(canvasOf(u).width).toBe(200);
    win.setRatio(2);
    await settle();
    expect(canvasOf(u).width).toBe(400);
    win.setRatio(1.5);
    await settle();
    expect(canvasOf(u).width).toBe(300);
    win.setRatio(1);
    await settle();
    expect(canvasOf(u).width).toBe(200);
    win.stop();
    u.destroy();
  });
});
