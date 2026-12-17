import { describe, expect, it } from "vitest";

import { inkOverFill } from "./inkOverFill";

const box = { left: 10, top: 10, width: 40, height: 14 };
const ctx = (rgba: [number, number, number, number]): CanvasRenderingContext2D =>
  ({ canvas: { width: 200, height: 100 }, getImageData: () => ({ data: Uint8ClampedArray.from(rgba) }) }) as unknown as CanvasRenderingContext2D;

describe("ink of an imported note over the fill the canvas shows under it", () => {
  it("turns the theme's light ink dark over a pale cell (a confusion matrix on a dark theme)", () => {
    expect(inkOverFill(ctx([217, 232, 240, 255]), box, "#e8e8e8")).toBe("#000000");
  });

  it("turns dark ink light over a dark fill", () => {
    expect(inkOverFill(ctx([10, 20, 40, 255]), box, "#222222")).toBe("#ffffff");
  });

  it("keeps an ink that already reads, and keeps the theme's rule over bare paper (a transparent pixel)", () => {
    expect(inkOverFill(ctx([217, 232, 240, 255]), box, "#222222")).toBe("#222222");
    expect(inkOverFill(ctx([0, 0, 0, 0]), box, "#e8e8e8")).toBe("#e8e8e8");
  });

  it("reads a framed note against its own face, not the canvas", () => {
    expect(inkOverFill(ctx([0, 0, 0, 255]), box, "#e8e8e8", "#ffff80")).toBe("#000000");
    expect(inkOverFill(ctx([255, 255, 255, 255]), box, "#222222", "#ffff80")).toBe("#222222");
  });
});

import { strokeOverFace } from "./inkOverFill";

describe("a frame's literal stroke against its face", () => {
  it("turns Origin's black frame light on a dark face and keeps it on a light one", () => {
    expect(strokeOverFace("#000000", "#0b0b0d")).toBe("#ffffff");
    expect(strokeOverFace("#000000", "#ffffff")).toBe("#000000");
  });
});
