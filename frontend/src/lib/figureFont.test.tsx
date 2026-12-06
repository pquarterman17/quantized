// The figure face: one family string for every canvas painter, a non-blocking load, and ONE rebuild of the open plots
// when the files arrive (the app never holds its first paint for the font).
import { act, renderHook } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

/** A stand-in `document.fonts`: `load` finishes when `finish()` is called, which also fires `loadingdone`. */
function fakeFonts(opts: { fail?: boolean } = {}) {
  const listeners = new Set<() => void>();
  const pending: (() => void)[] = [];
  let loaded = false;
  const set = {
    load: vi.fn(() => opts.fail ? Promise.reject(new Error("offline")) : new Promise<unknown[]>((r) => { pending.push(() => r([])); })),
    check: () => loaded,
    addEventListener: (_: string, fn: () => void) => void listeners.add(fn),
    removeEventListener: (_: string, fn: () => void) => void listeners.delete(fn),
  };
  Object.defineProperty(document, "fonts", { value: set, configurable: true });
  return { set, finish: () => { loaded = true; pending.forEach((f) => f()); listeners.forEach((fn) => fn()); }, listeners };
}

describe("figureFont", () => {
  beforeEach(() => vi.resetModules());
  afterEach(() => Reflect.deleteProperty(document, "fonts"));

  it("builds canvas fonts in the figure face, never a monospace or bare sans-serif", async () => {
    const m = await import("./figureFont");
    expect(m.figureFont(12)).toBe(`12px ${m.FIGURE_FAMILY}`);
    expect(m.figureFont(11, "italic ")).toBe(`italic 11px ${m.FIGURE_FAMILY}`);
    expect(m.FIGURE_FAMILY.startsWith("Arimo")).toBe(true);
  });

  it("starts the four loads without waiting, once however many callers", async () => {
    const f = fakeFonts();
    const m = await import("./figureFontLoad");
    const p = m.whenFigureFontReady();
    expect(m.whenFigureFontReady()).toBe(p);
    expect(f.set.load).toHaveBeenCalledTimes(4); // regular, bold, italic, bold italic
    f.finish();
    await p;
  });

  it("a plot hook is 0 until the face is in, then 1 exactly once, and unsubscribes on unmount", async () => {
    const f = fakeFonts();
    const m = await import("./figureFont");
    let renders = 0;
    const { result, unmount } = renderHook(() => (renders++, m.useFigureFontEpoch()));
    expect(result.current).toBe(0);
    const before = renders;
    act(() => f.finish());
    expect(result.current).toBe(1);
    expect(renders - before).toBeLessThanOrEqual(2); // one change, one render (StrictMode-free)
    act(() => f.finish()); // a later `loadingdone` (another face) does not change the epoch
    expect(result.current).toBe(1);
    unmount();
    expect(f.listeners.size).toBe(0);
  });

  it("a failed load still ends the wait, and the epoch stays 0 (the fallbacks draw)", async () => {
    fakeFonts({ fail: true });
    const m = await import("./figureFont");
    await expect((await import("./figureFontLoad")).whenFigureFontReady()).resolves.toBeUndefined();
    const { result } = renderHook(() => m.useFigureFontEpoch());
    expect(result.current).toBe(0);
  });

  it("is ready at once and constant where the Font Loading API is absent (a test DOM)", async () => {
    const m = await import("./figureFont");
    await expect((await import("./figureFontLoad")).whenFigureFontReady()).resolves.toBeDefined();
    expect(renderHook(() => m.useFigureFontEpoch()).result.current).toBe(0);
  });
});
