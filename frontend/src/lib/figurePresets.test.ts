import { FIGURE_STYLE_SIZE_CM, presetPageOptions } from "./figurePresets";
import { describe, expect, it } from "vitest";

describe("presetPageOptions", () => {
  it("states the page's own size: the preset's height once per row", () => {
    const [w, h] = FIGURE_STYLE_SIZE_CM.default!;
    const one = presetPageOptions("default", 1).find((o) => o.value === "default")!;
    const two = presetPageOptions("default", 2).find((o) => o.value === "default")!;
    expect(one.label).toContain(`${Math.round(w * 10) / 10}`);
    expect(two.label).toContain(`${Math.round(h * 2 * 10) / 10}`);
    expect(two.label).toContain("2 rows");
  });
});
