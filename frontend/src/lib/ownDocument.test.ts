// ownDocument.ts against a REAL second window: a separate jsdom window has its
// own Element/HTMLElement classes, its own ResizeObserver and its own pixel
// ratio, exactly the situation of a desktop window opened by the main page.

import { JSDOM } from "jsdom";
import { afterEach, describe, expect, it, vi } from "vitest";
import { isElement, isHtml, listen, observeResize, ownerDoc, ownerWin, pxRatioOf } from "./ownDocument";

type OtherWin = Window & typeof globalThis;

function otherWindow(): OtherWin {
  return new JSDOM("<!doctype html><body><div id=host></div></body>").window as unknown as OtherWin;
}

afterEach(() => {
  vi.unstubAllGlobals();
  document.body.innerHTML = "";
});

describe("ownerDoc / ownerWin", () => {
  it("answer the global document and window for the main page, with or without an element", () => {
    const el = document.body.appendChild(document.createElement("div"));
    expect(ownerDoc(el)).toBe(document);
    expect(ownerDoc(null)).toBe(document);
    expect(ownerDoc()).toBe(document);
    expect(ownerDoc(document)).toBe(document);
    expect(ownerWin(el)).toBe(window);
    expect(ownerWin(null)).toBe(window);
  });

  it("answer the other window's own document and window for its elements", () => {
    const w = otherWindow();
    const el = w.document.getElementById("host") as HTMLElement;
    expect(ownerDoc(el)).toBe(w.document);
    expect(ownerDoc(el)).not.toBe(document);
    expect(ownerDoc(w.document)).toBe(w.document);
    expect(ownerWin(el)).toBe(w);
    expect(ownerWin(w.document.body)).toBe(w);
  });

  it("falls back to the main window for a document that has no window", () => {
    const bare = document.implementation.createHTMLDocument("x");
    expect(ownerWin(bare.body)).toBe(window);
  });
});

describe("isHtml", () => {
  it("is true for an HTML element of either window, of the tag asked, and false for the rest", () => {
    const w = otherWindow();
    const other = w.document.createElement("canvas");
    expect(other instanceof HTMLCanvasElement).toBe(false); // the reason the helper exists
    expect(isHtml(other)).toBe(true);
    expect(isHtml(other, "canvas")).toBe(true);
    expect(isHtml(other, "input")).toBe(false);
    expect(isHtml(document.createElement("div"), "div")).toBe(true);
    expect(isHtml(document.createElementNS("http://www.w3.org/2000/svg", "svg"))).toBe(false);
    for (const v of [null, undefined, "div", {}, document, window]) expect(isHtml(v)).toBe(false);
  });
});

describe("isElement", () => {
  it("is true for an element of either window and false for everything else", () => {
    const w = otherWindow();
    const other = w.document.getElementById("host");
    // The reason the helper exists: the native check is wrong across windows.
    expect(other instanceof HTMLElement).toBe(false);
    expect(other instanceof Element).toBe(false);
    expect(isElement(other)).toBe(true);
    expect(isElement(document.createElement("div"))).toBe(true);
    expect(isElement(document.createElementNS("http://www.w3.org/2000/svg", "svg"))).toBe(true);
    for (const v of [null, undefined, 0, "div", {}, document, w.document, document.createTextNode("t"), window]) {
      expect(isElement(v)).toBe(false);
    }
  });
});

describe("pxRatioOf", () => {
  it("reads the ratio of the window that shows the element", () => {
    const w = otherWindow();
    Object.defineProperty(w, "devicePixelRatio", { value: 2.5, configurable: true });
    vi.stubGlobal("devicePixelRatio", 1.25);
    expect(pxRatioOf(w.document.body)).toBe(2.5);
    expect(pxRatioOf(document.body)).toBe(1.25);
    expect(pxRatioOf()).toBe(1.25);
  });

  it("never returns zero", () => {
    vi.stubGlobal("devicePixelRatio", 0);
    expect(pxRatioOf()).toBe(1);
  });
});

describe("listen", () => {
  it("adds the listener and returns the call that removes it", () => {
    const el = document.body.appendChild(document.createElement("button"));
    const fn = vi.fn();
    const off = listen(el, "click", fn);
    el.click();
    expect(fn).toHaveBeenCalledTimes(1);
    off();
    el.click();
    expect(fn).toHaveBeenCalledTimes(1);
  });

  it("removes a capture listener with the flag it was added with", () => {
    const outer = document.body.appendChild(document.createElement("div"));
    const inner = outer.appendChild(document.createElement("span"));
    const fn = vi.fn();
    const off = listen(outer, "click", fn, true);
    inner.click();
    expect(fn).toHaveBeenCalledTimes(1);
    off();
    inner.click();
    expect(fn).toHaveBeenCalledTimes(1);
  });

  it("hears the other document, and only the one it was put on", () => {
    const w = otherWindow();
    const fnOther = vi.fn();
    const fnMain = vi.fn();
    const offOther = listen(ownerDoc(w.document.body), "pointerup", fnOther);
    const offMain = listen(document, "pointerup", fnMain);
    w.document.body.dispatchEvent(new w.Event("pointerup", { bubbles: true }));
    expect(fnOther).toHaveBeenCalledTimes(1);
    expect(fnMain).not.toHaveBeenCalled(); // the old global-document listener was deaf to it
    offOther();
    offMain();
    w.document.body.dispatchEvent(new w.Event("pointerup", { bubbles: true }));
    expect(fnOther).toHaveBeenCalledTimes(1);
  });
});

describe("observeResize", () => {
  class FakeRO {
    static made: FakeRO[] = [];
    observed: Element[] = [];
    disconnected = false;
    constructor(public cb: ResizeObserverCallback, public label: string) {
      FakeRO.made.push(this);
    }
    observe(el: Element): void { this.observed.push(el); }
    disconnect(): void { this.disconnected = true; }
  }
  const classFor = (label: string): typeof ResizeObserver =>
    class extends FakeRO { constructor(cb: ResizeObserverCallback) { super(cb, label); } } as never;

  afterEach(() => { FakeRO.made = []; });

  it("creates the observer from the class of the window that shows the element", () => {
    const w = otherWindow();
    (w as unknown as { ResizeObserver: unknown }).ResizeObserver = classFor("other");
    vi.stubGlobal("ResizeObserver", classFor("main"));
    const a = w.document.getElementById("host") as HTMLElement;
    const off = observeResize(a, () => undefined);
    expect(FakeRO.made.map((o) => o.label)).toEqual(["other"]);
    expect(FakeRO.made[0].observed).toEqual([a]);
    off();
    expect(FakeRO.made[0].disconnected).toBe(true);
  });

  it("uses the main window's class for a main-page element and one observer for a list", () => {
    vi.stubGlobal("ResizeObserver", classFor("main"));
    const a = document.body.appendChild(document.createElement("div"));
    const b = document.body.appendChild(document.createElement("div"));
    observeResize([a, null, b, undefined], () => undefined);
    expect(FakeRO.made).toHaveLength(1);
    expect(FakeRO.made[0].label).toBe("main");
    expect(FakeRO.made[0].observed).toEqual([a, b]);
  });

  it("observes nothing, and still returns a callable disposer, with no element or no ResizeObserver", () => {
    vi.stubGlobal("ResizeObserver", undefined);
    const a = document.body.appendChild(document.createElement("div"));
    expect(() => observeResize(a, () => undefined)()).not.toThrow();
    vi.stubGlobal("ResizeObserver", classFor("main"));
    expect(() => observeResize(null, () => undefined)()).not.toThrow();
    expect(FakeRO.made).toHaveLength(0);
  });
});
