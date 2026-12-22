// The frozen-row band in a REAL second window: it measures the sticky header
// with a ResizeObserver, and one made by the main page never reports for an
// element of another window, so a header that grew (a longer comment) would
// leave the frozen rows overlapping it (plans/MULTI_WINDOW_PLAN.md step 2).
import { act, cleanup, render } from "@testing-library/react";
import { JSDOM } from "jsdom";
import { useRef } from "react";
import { afterEach, describe, expect, it, vi } from "vitest";

import { useRowBand } from "./useRowBand";

type OtherWin = Window & typeof globalThis;

function Probe() {
  const ref = useRef<HTMLDivElement>(null);
  const band = useRowBand(ref, [0, 1, 2], 1, new Set(), { start: 0, offset: 0 }, 20);
  return (
    <div ref={ref}>
      <div data-testid="head" />
      <span data-testid="h">{band.headerH}</span>
    </div>
  );
}

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

describe("useRowBand in a second window", () => {
  it("re-measures the header when the other window's observer reports", () => {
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
    const { getByTestId } = render(<Probe />, { container });
    const head = getByTestId("head");
    Object.defineProperty(head, "offsetHeight", { configurable: true, value: 44 });
    expect(mainRO).not.toHaveBeenCalled();
    const mine = watchers.find((x) => x.els.includes(head));
    expect(mine).toBeDefined();
    act(() => mine!.cb([], {} as ResizeObserver));
    expect(getByTestId("h").textContent).toBe("44");
  });
});
