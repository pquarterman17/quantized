// The figure face: one family string for every canvas painter, a non-blocking load, and ONE rebuild of the open plots
// when the files arrive (the app never holds its first paint for the font).
import { act, renderHook } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const withFonts = (fonts: unknown): void => void Object.defineProperty(document, "fonts", { value: fonts, configurable: true });

describe("figureFont", () => {
  beforeEach(() => vi.resetModules());
  afterEach(() => Reflect.deleteProperty(document, "fonts"));

  it("builds canvas fonts in the figure face, never a monospace or bare sans-serif", async () => {
    const m = await import("./figureFont");
    expect(m.figureFont(12)).toBe(`12px ${m.FIGURE_FAMILY}`);
    expect(m.figureFont(11, "italic ")).toBe(`italic 11px ${m.FIGURE_FAMILY}`);
    expect(m.FIGURE_FAMILY.startsWith("Arimo")).toBe(true);
    expect(m.FIGURE_TITLE_WEIGHT).toBe(400);
  });

  it("starts the loads without waiting, and bumps the epoch exactly once when they finish", async () => {
    const finishers: (() => void)[] = [];
    const load = vi.fn(() => new Promise<unknown[]>((r) => { finishers.push(() => r([])); }));
    withFonts({ load });
    const m = await import("./figureFont");
    const seen: number[] = [];
    const off = m.onFigureFontLoaded(() => seen.push(m.figureFontEpoch()));
    const p = m.whenFigureFontReady();
    expect(m.whenFigureFontReady()).toBe(p); // one load, however many callers
    expect(load).toHaveBeenCalledTimes(4); // regular, bold, italic, bold italic
    expect(m.figureFontEpoch()).toBe(0); // nothing waits and nothing has redrawn yet
    finishers.forEach((f) => f());
    await p;
    expect(seen).toEqual([1]);
    off();
  });

  it("a plot hook re-renders once when the font arrives, and a failed load still ends the wait", async () => {
    const load = vi.fn(() => Promise.reject(new Error("offline")));
    withFonts({ load });
    const m = await import("./figureFont");
    const { result } = renderHook(() => m.useFigureFontEpoch());
    expect(result.current).toBe(0);
    await act(async () => { await m.whenFigureFontReady(); });
    expect(result.current).toBe(1);
  });

  it("is ready at once where the Font Loading API is absent (a test DOM)", async () => {
    const m = await import("./figureFont");
    await expect(m.whenFigureFontReady()).resolves.toBeUndefined();
  });
});
