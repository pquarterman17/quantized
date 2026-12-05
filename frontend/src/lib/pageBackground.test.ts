import { describe, expect, it, vi } from "vitest";

import type uPlot from "uplot";
import { addPageBackdrop, plotAreaFillHook } from "../components/Stage/pageBackdrop";
import { sanitizePageSetup, type PageSetup } from "./pagesetup";

const PAGE: PageSetup = { width: 6, height: 4, unit: "in", margins: { left: 0, right: 0, top: 0, bottom: 0 }, aspectDerived: false };

describe("page background", () => {
  it("is read back as #rrggbb, anything else is dropped", () => {
    expect(sanitizePageSetup({ ...PAGE, background: "#FFE4B5" })?.background).toBe("#ffe4b5");
    for (const bad of ["red", "#fff", 7, null]) expect(sanitizePageSetup({ ...PAGE, background: bad })).not.toHaveProperty("background");
    expect(sanitizePageSetup(PAGE)).not.toHaveProperty("background");
  });
  it("is a div behind the panels over the page's box, and nothing without a colour", () => {
    const host = document.createElement("div");
    addPageBackdrop(host, [{ pageAspect: 1.5 }], PAGE, true, 900, 900);
    expect(host.children).toHaveLength(0);
    addPageBackdrop(host, [{ pageAspect: 1.5 }], { ...PAGE, background: "#ffe4b5" }, true, 900, 900);
    const el = host.firstElementChild as HTMLElement;
    expect(el.style.width).toBe("900px");
    expect(Number.parseFloat(el.style.height)).toBeCloseTo(600, 0); // 6 x 4 letterboxed
    expect(el.style.pointerEvents).toBe("none");
  });
});

describe("plot area over the page colour", () => {
  it("fills exactly the plot area with the plot background, before the curves", () => {
    const calls: unknown[][] = [];
    const ctx = { save: vi.fn(), restore: vi.fn(), fillRect: (...a: unknown[]) => calls.push(a), fillStyle: "" };
    plotAreaFillHook("#f7f7fa")({ ctx, bbox: { left: 40, top: 8, width: 300, height: 120 } } as unknown as uPlot);
    expect(calls).toEqual([[40, 8, 300, 120]]);
    expect(ctx.fillStyle).toBe("#f7f7fa");
  });
});
