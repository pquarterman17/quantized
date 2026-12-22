// The 3-D map in a REAL second window on a screen of another pixel ratio (a
// desktop window of its own, plans/MULTI_WINDOW_PLAN.md step 2): the window's
// own observer sizes it and its canvas takes that window's ratio.
import { act, cleanup, render, waitFor } from "@testing-library/react";
import { JSDOM } from "jsdom";
import { afterEach, describe, expect, it, vi } from "vitest";

import Map3dCanvas from "./Map3dCanvas";
import { sceneFromBody, type Scene3d } from "./scene3d";

type OtherWin = Window & typeof globalThis;
const SCENE = sceneFromBody({
  kind: "surface", x_axis: [0, 1, 2, 3], y_axis: [0, 1, 2, 3], title: "T", z_label: "M",
  z_grid: [[0, 1, 2, 3], [1, 2, 3, 4], [2, 3, 4, 5], [3, 4, 5, 6]],
}) as Scene3d;
const VIEW = { elev: 30, azim: -60, zoom: 1 };

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

describe("Map3dCanvas in a second window", () => {
  it("is sized by its own window's observer and paints at that window's pixel ratio", async () => {
    const w = new JSDOM("<!doctype html><body><div id=host></div></body>").window as unknown as OtherWin;
    Object.defineProperty(w, "devicePixelRatio", { configurable: true, value: 2 });
    const watchers: { cb: ResizeObserverCallback; els: Element[] }[] = [];
    (w as unknown as { ResizeObserver: unknown }).ResizeObserver = class {
      rec: { cb: ResizeObserverCallback; els: Element[] };
      constructor(cb: ResizeObserverCallback) { this.rec = { cb, els: [] }; watchers.push(this.rec); }
      observe(el: Element): void { this.rec.els.push(el); }
      disconnect(): void { this.rec.els = []; }
    };
    const mainRO = vi.fn();
    vi.stubGlobal("ResizeObserver", class { constructor() { mainRO(); } observe(): void {} disconnect(): void {} });
    const ctx = new Proxy({} as Record<string, unknown>, {
      get: (t, k: string) => (k in t ? t[k] : k === "measureText" ? () => ({ width: 20 }) : k === "createLinearGradient" ? () => ({ addColorStop() {} }) : () => undefined),
      set: (t, k: string, v) => ((t[k] = v), true),
    });
    w.HTMLCanvasElement.prototype.getContext = (() => ctx) as unknown as typeof w.HTMLCanvasElement.prototype.getContext;
    const container = w.document.getElementById("host") as HTMLElement;
    render(<Map3dCanvas scene={SCENE} view={VIEW} onCommit={() => undefined} home={VIEW} label="3-D surface" />, { container });
    expect(mainRO).not.toHaveBeenCalled();
    const host = watchers.flatMap((x) => x.els)[0] as HTMLElement;
    expect(host.ownerDocument).toBe(w.document);
    Object.defineProperties(host, { clientWidth: { configurable: true, value: 300 }, clientHeight: { configurable: true, value: 200 } });
    act(() => watchers.forEach((x) => x.cb([], {} as ResizeObserver)));
    const canvas = container.querySelector("canvas") as HTMLCanvasElement;
    await waitFor(() => expect(canvas.width).toBe(600)); // 300 css px at the other window's ratio of 2
  });
});
