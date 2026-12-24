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
const ready = (u: uPlot) => (readoutPlugin(() => {}).hooks.ready as (u: uPlot) => void)(u);
const under = (el: Element | null) => void (document.elementFromPoint = () => el);
const move = (x: number, y: number) => document.body.dispatchEvent(new MouseEvent("mousemove", { bubbles: true, clientX: x, clientY: y }));

afterEach(() => {
  document.body.replaceChildren();
  delete (document as { elementFromPoint?: unknown }).elementFromPoint;
});

describe("the data cursor after a plot rebuild", () => {
  it("is put back under a resting pointer", () => {
    ready(plot().u); // the first plot starts the watch
    move(130, 90);
    const next = plot(); // rebuilt: no mouse event reaches it
    under(next.over);
    ready(next.u);
    expect(next.setCursor).toHaveBeenCalledExactlyOnceWith({ left: 30, top: 40 });
  });

  it("is left alone when something else covers the point, or the pointer left the window", () => {
    ready(plot().u);
    move(130, 90);
    const covered = plot();
    under(document.body);
    ready(covered.u);
    expect(covered.setCursor).not.toHaveBeenCalled();

    const gone = plot();
    under(gone.over);
    document.documentElement.dispatchEvent(new MouseEvent("mouseleave"));
    ready(gone.u);
    expect(gone.setCursor).not.toHaveBeenCalled();
  });
});
