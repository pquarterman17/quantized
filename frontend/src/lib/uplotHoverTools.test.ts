import { describe, expect, it } from "vitest";
import type uPlot from "uplot";

import { hoverPlugin } from "./uplotHoverTools";

// A stand-in uPlot: x pixel = 10 * value, y pixel = 100 - value.
function fake(over: HTMLElement) {
  const u = {
    data: [[0, 1, 2, 3], [10, 20, 30, 40], [5, 5, 5, 5]],
    series: [{ sorted: 1 }, { label: "A", scale: "y" }, { label: "B", scale: "y" }],
    cursor: { left: 12, top: 78, idx: 1, move: undefined as unknown },
    select: { width: 0 },
    over,
    valToPos: (v: number, k: string) => (k === "x" ? v * 10 : 100 - v),
    posToIdx: (l: number) => Math.round(l / 10),
  };
  return u as unknown as uPlot & typeof u;
}
const run = (hook: unknown, u: uPlot) => (hook as (u: uPlot) => void)(u);

describe("hoverPlugin", () => {
  it("pointer: tips the nearest point within reach, hides far away", () => {
    const over = document.createElement("div");
    const u = fake(over);
    const p = hoverPlugin("pointer");
    run(p.hooks.init, u);
    run(p.hooks.setCursor, u);
    const tip = over.querySelector<HTMLElement>(".qzk-hover-tip")!;
    expect(tip.style.display).toBe("block");
    expect(tip.textContent).toBe("A  x 1  y 20");
    u.cursor.top = 10; // nowhere near either curve
    run(p.hooks.setCursor, u);
    expect(tip.style.display).toBe("none");
  });

  it("cursor: both guides snap to the nearest point (the horizontal one no longer follows the mouse)", () => {
    const u = fake(document.createElement("div"));
    run(hoverPlugin("cursor").hooks.init, u);
    const move = u.cursor.move as (u: uPlot, l: number, t: number) => [number, number];
    expect(move(u, 13, 80)).toEqual([10, 80]); // x snaps to row 1; y to A (100 - 20)
    expect(move(u, 13, 96)).toEqual([10, 95]); // closer to B
    expect(move(u, -10, -10)).toEqual([-10, -10]); // off the plot: untouched
  });
});
