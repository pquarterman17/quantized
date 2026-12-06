import { describe, expect, it } from "vitest";

import { neighbourRightOf, noteFrame, slotYTitleX } from "./statYTitleSlot";

describe("slotYTitleX", () => {
  it("keeps the usual place with no neighbour or one far enough left", () => {
    expect(slotYTitleX(6, 16, 80, 24, null)).toBe(6);
    expect(slotYTitleX(6, 16, 80, 24, 2)).toBe(6);
  });
  it("starts right of a neighbour's frame that the usual place would cross", () => {
    expect(slotYTitleX(6, 16, 90, 24, 10)).toBe(13); // 10 + 3 air; room until 90 - 7 - 24 - 3 - 16 = 40
  });
  it("is null (not drawn) when no room is left between the neighbour and this panel's own numbers", () => {
    expect(slotYTitleX(6, 16, 90, 24, 40)).toBeNull();
  });
});

function canvasAt(left: number, top: number, w: number, h: number): HTMLCanvasElement {
  const c = document.createElement("canvas");
  c.getBoundingClientRect = () => ({ left, top, width: w, height: h, right: left + w, bottom: top + h, x: left, y: top, toJSON: () => ({}) }) as DOMRect;
  document.body.appendChild(c);
  return c;
}
const ctxOf = (canvas: HTMLCanvasElement) => ({ canvas }) as unknown as CanvasRenderingContext2D;

describe("neighbourRightOf: panels of one page", () => {
  it("finds the frame left of this one that overlaps the title's span, in this canvas's px", () => {
    const b = canvasAt(100, 50, 300, 200);
    noteFrame(ctxOf(b), { left: 40, top: 20, width: 240, height: 150 }); // right edge on the page: 380
    const c = canvasAt(386, 50, 200, 200); // its left margin starts inside b's frame
    noteFrame(ctxOf(c), { left: 80, top: 20, width: 100, height: 150 });
    expect(neighbourRightOf(ctxOf(c), 80, 40, 120)).toBe(380 - 386);
    expect(slotYTitleX(6, 16, 80, 24, 380 - 386)).toBe(6 + 0); // -6 + 3 <= 6: the usual place is clear
    b.remove();
    c.remove();
  });
  it("ignores a frame below this title's span, one to the right, and a canvas with no frame", () => {
    const a = canvasAt(0, 400, 200, 100);
    noteFrame(ctxOf(a), { left: 20, top: 10, width: 100, height: 80 });
    const own = canvasAt(300, 0, 200, 200);
    noteFrame(ctxOf(own), { left: 80, top: 20, width: 100, height: 150 });
    const bare = canvasAt(100, 0, 100, 100);
    expect(neighbourRightOf(ctxOf(own), 80, 40, 120)).toBeNull();
    for (const e of [a, own, bare]) e.remove();
  });
});

describe("drawValueAxis beside a neighbouring panel", () => {
  async function draw(neighbourRight: number) {
    const { drawValueAxis } = await import("./statAxisDraw");
    const b = canvasAt(0, 0, 300, 200);
    noteFrame(ctxOf(b), { left: 20, top: 20, width: neighbourRight - 20, height: 150 });
    const c = canvasAt(300 - 40, 0, 300, 200); // c's canvas starts 40 px inside b's
    const texts: { t: string; x: number }[] = [];
    let tx = 0;
    const ctx = new Proxy({ canvas: c } as Record<string | symbol, unknown>, {
      get: (o, k) => {
        if (k in o) return o[k];
        if (k === "measureText") return (s: string) => ({ width: s.length * 6 });
        if (k === "translate") return (x: number) => { tx = x; };
        if (k === "fillText") return (t: string) => texts.push({ t, x: tx });
        return () => undefined;
      },
      set: () => true,
    }) as unknown as CanvasRenderingContext2D;
    drawValueAxis(ctx, { x: 110, y: 20, w: 150, h: 150, t: { tick: 12, title: 14, legend: 12, note: 11 } } as never, [0, 10], "Y", "#000", "#555");
    const out = { titles: texts.filter((e) => e.t === "Y"), tip: c.title };
    b.remove();
    c.remove();
    return out;
  }
  it("moves the title right of the neighbour's frame when it fits", async () => {
    const { titles } = await draw(300 - 40 + 30); // neighbour frame ends 30 px into c's canvas
    expect(titles).toHaveLength(1);
    expect(titles[0].x).toBeGreaterThanOrEqual(33);
  });
  it("does not draw it, and keeps its text in the tooltip, when no room is left", async () => {
    const { titles, tip } = await draw(300 - 40 + 95);
    expect(titles).toHaveLength(0);
    expect(tip).toBe("Y");
  });
});
