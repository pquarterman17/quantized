import { describe, expect, it } from "vitest";

import { fitTitle, fitTitleScaled, MIN_TITLE_PX } from "./titleFit";

const ctx = { measureText: (s: string) => ({ width: s.length * 8 }) as TextMetrics };

describe("fitTitle", () => {
  it("returns a title that fits unchanged", () => {
    expect(fitTitle(ctx, "R²", 100)).toBe("R²");
    expect(fitTitle(ctx, "ten chars!", 80)).toBe("ten chars!");
  });
  it("cuts a long title to the room, ending in an ellipsis", () => {
    const out = fitTitle(ctx, "RMSE(cm³/cm³)", 64);
    expect(out).toBe("RMSE(cm…");
    expect(ctx.measureText(out).width).toBeLessThanOrEqual(64);
  });
  it("keeps one letter and the mark when almost nothing fits, and the whole title when the room is unknown", () => {
    expect(fitTitle(ctx, "Range", 5)).toBe("R…");
    expect(fitTitle(ctx, "Range", 0)).toBe("Range");
    expect(fitTitle(ctx, "Range", Number.NaN)).toBe("Range");
  });
});

describe("fitTitleScaled: smaller before it is cut", () => {
  const title = "difference in sheet resistance (Ohm/sq)"; // 39 chars = 312 px at 8 px a char
  it("leaves a title that fits whole and full size", () => {
    expect(fitTitleScaled(ctx, title, 320, 12)).toEqual({ text: title, scale: 1 });
  });
  it("sets a too-long title smaller, whole, at the first size that holds it (no ellipsis)", () => {
    expect(fitTitleScaled(ctx, title, 270, 12)).toEqual({ text: title, scale: 0.85 }); // 312 * 0.85 = 265
    expect(fitTitleScaled(ctx, title, 200, 12)).toEqual({ text: title, scale: 0.6 }); // 0.7 = 218 > 200; 0.6 = 187
  });
  it("cuts only at the smallest size, to the room that size gives", () => {
    const out = fitTitleScaled(ctx, title, 100, 12); // even 0.5 (156 px) does not hold it
    expect(out.scale).toBe(0.5);
    expect(out.text.endsWith("…")).toBe(true);
    expect(ctx.measureText(out.text).width * out.scale).toBeLessThanOrEqual(100);
  });
  it("never goes under the smallest size: a 7 px title is set at most 0.7 of the way down", () => {
    const out = fitTitleScaled(ctx, title, 100, 7);
    expect(7 * out.scale).toBeGreaterThanOrEqual(MIN_TITLE_PX);
  });
});
