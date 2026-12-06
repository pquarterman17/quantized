import { describe, expect, it } from "vitest";

import { fitNotedCaption } from "./statCaptionFit";

describe("fitNotedCaption", () => {
  const ctx = { measureText: (s: string) => ({ width: s.length * 6 }) } as unknown as CanvasRenderingContext2D;
  it("keeps the whole note when it fits, shortens it, then drops it, never cutting the middle", () => {
    expect(fitNotedCaption(ctx, "Land cover", 2, "", 150, 300)).toBe("Land cover · 1 in 2 labels shown");
    expect(fitNotedCaption(ctx, "Land cover", 2, "", 60, 120)).toBe("Land cover · 1 in 2"); // room 116 px
    expect(fitNotedCaption(ctx, "Land cover", 2, "", 40, 80)).toBe("Land cover"); // room 76 px
    expect(fitNotedCaption(ctx, "", 4, "", 45, 90)).toBe("1 in 4"); // no caption: the short note alone
    expect(fitNotedCaption(ctx, "", 4, "", 15, 30)).toBe("");
  });
  it("is the caption alone with no thinning, and cuts only a caption too long on its own", () => {
    expect(fitNotedCaption(ctx, "Land cover", 1, "", 150, 300)).toBe("Land cover");
    expect(fitNotedCaption(ctx, "A very long caption indeed", 1, "", 40, 80)).toContain("…");
  });
  it("treats a caption of blanks as no caption (no lone dot before the note)", () => {
    expect(fitNotedCaption(ctx, " ", 3, "", 60, 120)).toBe("1 in 3 labels shown");
  });
});
