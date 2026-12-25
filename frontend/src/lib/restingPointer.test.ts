// A rebuilt plot gets the cursor back when the pointer still rests on it.

import type uPlot from "uplot";
import { afterEach, describe, expect, it, vi } from "vitest";

import { readoutPlugin } from "./uplotPointerTools";

function plot() {
  const over = document.body.appendChild(document.createElement("div"));
  over.getBoundingClientRect = () => ({ left: 100, top: 50, width: 400, height: 300 }) as DOMRect;
  const setCursor = vi.fn();
  return { over, setCursor, u: { over, setCursor } as unknown as uPlot };
}
const ready = async (u: uPlot) => {
  (readoutPlugin(() => {}).hooks.ready as (u: uPlot) => void)(u);
  await Promise.resolve();
};
const under = (el: Element | null) => void (document.elementFromPoint = () => el);
const move = (x: number, y: number) => document.body.dispatchEvent(new MouseEvent("mousemove", { bubbles: true, clientX: x, clientY: y }));

afterEach(() => {
  document.body.replaceChildren();
  delete (document as { elementFromPoint?: unknown }).elementFromPoint;
});

describe("the data cursor after a plot rebuild", () => {
  it("is put back under a resting pointer", async () => {
    await ready(plot().u); // the first plot starts the watch
    move(130, 90);
    const next = plot(); // rebuilt: no mouse event reaches it
    under(next.over);
    await ready(next.u);
    expect(next.setCursor).toHaveBeenCalledExactlyOnceWith({ left: 30, top: 40 });
  });

  it("is left alone when something else covers the point, or the pointer left the window", async () => {
    await ready(plot().u);
    move(130, 90);
    const covered = plot();
    under(document.body);
    await ready(covered.u);
    expect(covered.setCursor).not.toHaveBeenCalled();

    const gone = plot();
    under(gone.over);
    document.documentElement.dispatchEvent(new MouseEvent("mouseleave"));
    await ready(gone.u);
    expect(gone.setCursor).not.toHaveBeenCalled();
  });

  // A default-prevented drag (a splitter) sends pointer events and no mousemove.
  it("follows the pointer through a drag that sends no mousemove", async () => {
    await ready(plot().u);
    move(130, 90);
    for (const type of ["pointerdown", "pointermove", "pointerup"]) {
      document.body.dispatchEvent(new MouseEvent(type, { bubbles: true, clientX: 900, clientY: 90 }));
    }
    const next = plot();
    document.elementFromPoint = (x) => (x < 500 ? next.over : document.body);
    await ready(next.u);
    expect(next.setCursor).not.toHaveBeenCalled();
  });

  it("is forgotten when the pointer leaves the document or is cancelled", async () => {
    await ready(plot().u);
    for (const [target, type] of [[document.documentElement, "pointerleave"], [document.body, "pointercancel"]] as const) {
      move(130, 90);
      target.dispatchEvent(new MouseEvent(type, { bubbles: type === "pointercancel" }));
      const next = plot();
      under(next.over);
      await ready(next.u);
      expect(next.setCursor, type).not.toHaveBeenCalled();
    }
  });

  it("is put back after the sibling panels built after it have cleared the shared readout", async () => {
    await ready(plot().u);
    move(130, 90);
    let readout: string | null = null;
    const under1 = plot();
    under1.setCursor.mockImplementation(() => (readout = "shown"));
    under(under1.over);
    queueMicrotask(() => (readout = null)); // the next panel's first paint, queued when it was built: before this one's runs
    (readoutPlugin(() => {}).hooks.ready as (u: uPlot) => void)(under1.u);
    await Promise.resolve();
    await Promise.resolve();
    expect(readout).toBe("shown");
  });
});
