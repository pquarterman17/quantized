// The figure face: one family string for every canvas painter, a non-blocking load, and ONE rebuild of the open plots
// when the files arrive (the app never holds its first paint for the font).
import { act, renderHook } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

/** A stand-in `document.fonts`: every `load` resolves with its face when `finish()` is called. `check` is always true, as in
 *  a browser on a machine with a font called Arimo (or a system substitute for it) while the bundled file is in flight. */
function fakeFonts(opts: { fail?: boolean; faces?: unknown[] } = {}) {
  const pending: (() => void)[] = [];
  const set = {
    load: vi.fn(() => opts.fail ? Promise.reject(new Error("offline")) : new Promise<unknown[]>((r) => { pending.push(() => r(opts.faces ?? [{}])); })),
    check: () => true,
  };
  Object.defineProperty(document, "fonts", { value: set, configurable: true });
  return { set, finish: async () => { pending.forEach((f) => f()); await Promise.resolve(); } };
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

  it("subscribing starts the four loads, none of them awaited", async () => {
    const f = fakeFonts();
    const m = await import("./figureFont");
    renderHook(() => m.useFigureFontEpoch());
    expect(f.set.load).toHaveBeenCalledTimes(4); // regular, bold, italic, bold italic
  });

  it("is 0 until the bundled face itself is in (whatever `check` says), then 1 exactly once; a later plot starts at 1", async () => {
    const f = fakeFonts();
    const m = await import("./figureFont");
    let renders = 0;
    const { result } = renderHook(() => (renders++, m.useFigureFontEpoch()));
    expect(result.current).toBe(0);
    const before = renders;
    await act(() => f.finish());
    expect(result.current).toBe(1);
    expect(renders - before).toBe(1);
    await act(() => f.finish());
    expect(renders - before).toBe(1);
    expect(renderHook(() => m.useFigureFontEpoch()).result.current).toBe(1);
  });

  it("a plot closed before the face arrives is not rendered again", async () => {
    const f = fakeFonts();
    const m = await import("./figureFont");
    let renders = 0;
    const { unmount } = renderHook(() => (renders++, m.useFigureFontEpoch()));
    unmount();
    const before = renders;
    await act(() => f.finish());
    expect(renders).toBe(before);
  });

  it("stays 0 when no face matches (nothing arrived)", async () => {
    const f = fakeFonts({ faces: [] });
    const m = await import("./figureFont");
    const { result } = renderHook(() => m.useFigureFontEpoch());
    await act(() => f.finish());
    expect(result.current).toBe(0);
  });

  it("a failed load is swallowed and the epoch stays 0 (the fallbacks draw)", async () => {
    fakeFonts({ fail: true });
    const m = await import("./figureFont");
    const { unmount } = renderHook(() => m.useFigureFontEpoch());
    await Promise.resolve();
    unmount();
    expect(renderHook(() => m.useFigureFontEpoch()).result.current).toBe(0);
  });

  it("does nothing and stays 0 where the Font Loading API is absent (a test DOM)", async () => {
    const m = await import("./figureFont");
    expect(renderHook(() => m.useFigureFontEpoch()).result.current).toBe(0);
  });
});
