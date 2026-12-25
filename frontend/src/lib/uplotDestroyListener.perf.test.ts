// A destroyed plot must leave no window listener behind: the per-window ratio
// transform (scripts/uplotPerWindowRatio.mjs) once renamed the one uPlot adds
// and not the one it removes, so every closed plot stayed in memory.
import uPlot from "uplot";
import { afterEach, describe, expect, it, vi } from "vitest";

afterEach(() => vi.restoreAllMocks());

describe("uPlot destroy", () => {
  it("removes the pixel-ratio listener it added", () => {
    const live = new Set<EventListenerOrEventListenerObject>();
    const add = window.addEventListener.bind(window);
    const remove = window.removeEventListener.bind(window);
    vi.spyOn(window, "addEventListener").mockImplementation((type, fn, opts) => {
      if (type === "dppxchange") live.add(fn);
      add(type, fn, opts);
    });
    vi.spyOn(window, "removeEventListener").mockImplementation((type, fn, opts) => {
      if (type === "dppxchange") live.delete(fn);
      remove(type, fn, opts);
    });
    const host = document.body.appendChild(document.createElement("div"));
    const plot = new uPlot({ width: 200, height: 100, series: [{}, {}] }, [[1, 2], [3, 4]], host);
    expect(live.size).toBe(1);
    plot.destroy();
    expect(live.size).toBe(0);
    host.remove();
  });
});
