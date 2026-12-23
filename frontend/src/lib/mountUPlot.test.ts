// mountUPlot against a REAL second window (a separate jsdom window with its
// own classes), the situation of a plot in a desktop window of its own.

import { JSDOM } from "jsdom";
import uPlot from "uplot";
import { afterEach, describe, expect, it, vi } from "vitest";
import { mountUPlot } from "./mountUPlot";

// uPlot reads a bare `matchMedia` when it loads; jsdom has none.
vi.hoisted(() => {
  const mm = () => ({ matches: false, addEventListener() {}, removeEventListener() {} });
  Object.assign(globalThis, { matchMedia: (globalThis as { matchMedia?: unknown }).matchMedia ?? mm });
});

type OtherWin = Window & typeof globalThis;
const OPTS: uPlot.Options = { width: 200, height: 120, series: [{}, { stroke: "red" }] };
const DATA: uPlot.AlignedData = [[1, 2, 3], [4, 5, 6]];

function otherHost(): HTMLElement {
  const w = new JSDOM("<!doctype html><body><div id=host></div></body>").window as unknown as OtherWin;
  return w.document.getElementById("host") as HTMLElement;
}

afterEach(() => void (document.body.innerHTML = ""));

describe("mountUPlot", () => {
  it("builds into a host of the main document as before", () => {
    const host = document.body.appendChild(document.createElement("div"));
    const u = mountUPlot(OPTS, DATA, host);
    expect(host.contains(u.root)).toBe(true);
    u.destroy();
  });

  it("builds into a host of another window (the bare constructor throws there)", () => {
    const host = otherHost();
    // The reason the helper exists: uPlot's own check is wrong across windows.
    expect(() => new uPlot(OPTS, DATA, host)).toThrow();
    const u = mountUPlot(OPTS, DATA, host);
    expect(host.contains(u.root)).toBe(true);
    expect(u.root.ownerDocument).toBe(host.ownerDocument);
    u.destroy();
  });

  it("builds into a host made in another window and moved back into the main document (its class is not the main window's)", () => {
    const host = otherHost();
    document.body.appendChild(host); // adopted: the element keeps the other window's classes
    expect(host.ownerDocument).toBe(document);
    expect(host instanceof HTMLElement).toBe(false);
    const u = mountUPlot(OPTS, DATA, host);
    expect(host.contains(u.root)).toBe(true);
    u.destroy();
  });

  it("ends a drag that is released in the other window", () => {
    const host = otherHost();
    const u = mountUPlot(OPTS, DATA, host);
    const doc = host.ownerDocument;
    const W = doc.defaultView as OtherWin;
    let ups = 0;
    const count = () => void ups++;
    document.addEventListener("mouseup", count);
    u.over.dispatchEvent(new W.MouseEvent("mousedown", { bubbles: true, button: 0 }));
    doc.dispatchEvent(new W.MouseEvent("mouseup", { bubbles: true }));
    expect(ups).toBe(1);
    doc.dispatchEvent(new W.MouseEvent("mouseup", { bubbles: true })); // a release with no drag is not forwarded
    expect(ups).toBe(1);
    document.removeEventListener("mouseup", count);
    u.destroy();
  });
});
