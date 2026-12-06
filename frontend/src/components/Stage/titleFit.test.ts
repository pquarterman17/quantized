import { describe, expect, it } from "vitest";

import { fitTitle } from "./titleFit";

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
