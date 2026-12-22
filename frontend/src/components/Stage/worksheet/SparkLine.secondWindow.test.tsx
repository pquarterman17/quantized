// The worksheet's sparkline in a REAL second window whose screen has another
// pixel ratio (a desktop window of its own on a second monitor,
// plans/MULTI_WINDOW_PLAN.md step 2): the canvas must take the ratio of the
// window that shows it, not the main window's.
import { cleanup, render, waitFor } from "@testing-library/react";
import { JSDOM } from "jsdom";
import { afterEach, describe, expect, it, vi } from "vitest";

import SparkLine from "./SparkLine";

type OtherWin = Window & typeof globalThis;

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

describe("SparkLine in a second window", () => {
  it("sizes its canvas by the pixel ratio of the window that shows it", async () => {
    const w = new JSDOM("<!doctype html><body><div id=host></div></body>").window as unknown as OtherWin;
    Object.defineProperty(w, "devicePixelRatio", { configurable: true, value: 2 });
    vi.stubGlobal("devicePixelRatio", 1); // the main window
    const ctx = new Proxy({}, { get: (_t, k) => (k === "canvas" ? undefined : () => undefined), set: () => true });
    w.HTMLCanvasElement.prototype.getContext = (() => ctx) as unknown as typeof w.HTMLCanvasElement.prototype.getContext;
    const container = w.document.getElementById("host") as HTMLElement;
    const data = { time: [0, 1, 2, 3], values: [[1], [3], [2], [4]] };
    render(<SparkLine data={data} col={0} drop={undefined} cellWidth={102} label="a" />, { container });
    const canvas = container.querySelector("canvas") as HTMLCanvasElement;
    expect(canvas.ownerDocument).toBe(w.document);
    await waitFor(() => expect(canvas.width).toBe(80 * 2)); // the cell less its padding, at the other screen's ratio
  });
});
