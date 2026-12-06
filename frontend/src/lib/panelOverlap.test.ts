import { describe, expect, it } from "vitest";
import { rectsOverlap, straddlingLayers } from "./panelOverlap";

const r = (left: number, top: number, width: number, height: number) => ({ pageRect: { left, top, width, height } });

describe("straddlingLayers", () => {
  it("finds an inset that hangs past its parent's frame", () => {
    expect(straddlingLayers([r(0.1, 0.1, 0.6, 0.6), r(0.5, 0.5, 0.4, 0.4)])).toEqual([0, 1]);
  });
  it("allows a nested inset fully inside its parent", () => {
    expect(straddlingLayers([r(0.1, 0.1, 0.6, 0.6), r(0.4, 0.4, 0.2, 0.2)])).toBeNull();
    expect(straddlingLayers([r(0.4, 0.4, 0.2, 0.2), r(0.1, 0.1, 0.6, 0.6)])).toBeNull();
  });
  it("allows panels side by side, even touching", () => {
    expect(straddlingLayers([r(0.05, 0.1, 0.4, 0.8), r(0.45, 0.1, 0.4, 0.8)])).toBeNull();
    expect(straddlingLayers([r(0.05, 0.1, 0.4, 0.4), r(0.5, 0.5, 0.4, 0.4)])).toBeNull();
  });
  it("ignores a layer with no page position", () => {
    expect(straddlingLayers([r(0.1, 0.1, 0.6, 0.6), {}])).toBeNull();
  });
  it("counts only more than 2 % of the smaller frame as overlap", () => {
    expect(rectsOverlap(r(0, 0, 1, 1).pageRect, r(0.999, 0.999, 1, 1).pageRect)).toBe(false);
  });
});
