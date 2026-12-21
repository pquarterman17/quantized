import { describe, expect, it } from "vitest";
import type uPlot from "uplot";

import { moveAside } from "./legendAutoPlace";

const plot = (n: number) => ({ data: [[0, 1], [1, 2]], series: [{}, ...Array.from({ length: n }, () => ({ show: true }))] }) as unknown as uPlot;
const stage = () => document.createElement("div");
const box = (w: number) => Object.defineProperty(document.createElement("div"), "offsetWidth", { value: w }) as HTMLElement;

describe("auto legend that every spot would put on a curve", () => {
  it("moves beside the frame when the best spot still holds curve points", () => {
    const s = stage();
    moveAside(plot(5), s, box(200), 570, 570, 33);
    expect(s.hasAttribute("data-lg-out")).toBe(true);
  });
  it("stays in the frame when a spot is clear, with one series, in a narrow stage or when it is too wide", () => {
    for (const [n, w, bw, best] of [[5, 570, 200, 0], [1, 570, 200, 33], [5, 400, 200, 33], [5, 570, 300, 33]] as const) {
      const s = stage();
      moveAside(plot(n), s, box(bw), w, w, best);
      expect(s.hasAttribute("data-lg-out")).toBe(false);
    }
  });
  it("keeps its place for the same data and stage width, and re-decides when they change", () => {
    const s = stage();
    const u = plot(5);
    moveAside(u, s, box(200), 570, 570, 33);
    moveAside(u, s, box(200), 351, 570, 0); // the narrower frame it left: not a new decision
    expect(s.hasAttribute("data-lg-out")).toBe(true);
    moveAside(u, s, box(200), 351, 700, 0); // the stage was resized
    expect(s.hasAttribute("data-lg-out")).toBe(false);
  });
});
