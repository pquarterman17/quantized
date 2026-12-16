// A journal preset picked over a page (an Origin page) resizes the page to the preset's width, keeping the page's aspect.
import { describe, expect, it } from "vitest";

import type { PageSetup } from "../../../lib/pagesetup";
import { pageForPreset } from "./canonicalPage";

const page: PageSetup = { width: 10.72, height: 8.205, unit: "in", margins: { left: 0, right: 0, top: 0, bottom: 0 } as PageSetup["margins"], aspectDerived: true };

describe("pageForPreset", () => {
  it("takes the preset's width in cm and keeps the page's aspect", () => {
    const next = pageForPreset(page, "aps")!;
    expect(next).toMatchObject({ width: 8.6, unit: "cm", aspectDerived: false });
    expect(next.height / next.width).toBeCloseTo(8.205 / 10.72, 3);
    expect(next.margins).toEqual(page.margins);
  });
  it("changes nothing without a page, or for an unknown preset", () => {
    expect(pageForPreset(null, "aps")).toBeNull();
    expect(pageForPreset(page, "nope")).toBeNull();
  });
});
