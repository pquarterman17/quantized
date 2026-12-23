// The page's stylesheets in a window of its own: rebuilt from rules, in document order, late ones in place, removed ones
// gone, unreadable ones cloned. jsdom has no constructable sheets, so the window gets a recording stand-in for them.
import { JSDOM } from "jsdom";
import { afterEach, describe, expect, it } from "vitest";

import { mirrorStyles } from "./popoutStyles";

class FakeSheet {
  text = "";
  constructor(public opts: { baseURL?: string; media?: string }) {}
  replaceSync(t: string): void {
    this.text = t;
  }
}

function windowWithSheets(): { doc: Document; adopted: () => FakeSheet[] } {
  const w = new JSDOM("<!doctype html><body></body>").window as unknown as Window & typeof globalThis;
  (w as unknown as { CSSStyleSheet: unknown }).CSSStyleSheet = FakeSheet;
  Object.defineProperty(w.document, "adoptedStyleSheets", { value: [], writable: true, configurable: true });
  return { doc: w.document, adopted: () => (w.document as unknown as { adoptedStyleSheets: FakeSheet[] }).adoptedStyleSheets };
}

const added: Element[] = [];
const style = (css: string, media?: string, before?: Element): HTMLStyleElement => {
  const el = document.createElement("style");
  el.textContent = css;
  if (media) el.media = media;
  document.head.insertBefore(el, before ?? null);
  added.push(el);
  return el;
};
const later = () => new Promise((r) => setTimeout(r, 0));
afterEach(() => {
  while (added.length) added.pop()?.remove();
});

describe("mirrorStyles", () => {
  it("adopts a rebuilt sheet for each page sheet, in document order, with its media", () => {
    const { doc, adopted } = windowWithSheets();
    style(".a { color: red; }");
    style(".b { color: blue; }", "print");
    const stop = mirrorStyles(document, doc, []);
    expect(adopted().map((s) => s.text)).toEqual([expect.stringContaining(".a"), expect.stringContaining(".b")]);
    expect(adopted()[1].opts.media).toBe("print");
    expect(adopted()[0].opts.baseURL).toBe(document.baseURI);
    stop();
  });

  it("puts a sheet a lazy chunk adds later in its place, and drops one that is taken away", async () => {
    const { doc, adopted } = windowWithSheets();
    const first = style(".first { top: 0; }");
    const last = style(".last { top: 3px; }");
    const stop = mirrorStyles(document, doc, []);
    style(".middle { top: 1px; }", undefined, last); // a later chunk's sheet lands between the two in the page
    await later();
    expect(adopted().map((s) => s.text.match(/\.(\w+)/)?.[1])).toEqual(["first", "middle", "last"]);
    first.remove();
    await later();
    expect(adopted().map((s) => s.text.match(/\.(\w+)/)?.[1])).toEqual(["middle", "last"]);
    stop();
  });

  it("clones a sheet that cannot be read yet (a link still loading) and waits for it", () => {
    const { doc, adopted } = windowWithSheets();
    const link = document.createElement("link");
    link.rel = "stylesheet";
    link.href = "http://localhost/late.css";
    document.head.appendChild(link);
    added.push(link);
    style(".ok { top: 0; }");
    const pending: Promise<void>[] = [];
    const stop = mirrorStyles(document, doc, pending);
    expect(doc.head.querySelector('link[href="http://localhost/late.css"]')).not.toBeNull();
    expect(pending).toHaveLength(1);
    expect(adopted()).toHaveLength(1);
    stop();
  });
});
