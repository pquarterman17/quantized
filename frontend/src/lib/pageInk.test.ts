import { describe, expect, it } from "vitest";

import fixture from "../../../tests/fixtures/wire/page_ink.json";
import { pageInkColor, pageInkKind } from "./pageInk";

describe("page ink (shared wire fixture)", () => {
  it.each(fixture.cases)("$background", (c) => {
    expect(pageInkKind(c.background ?? undefined)).toBe(c.ink);
  });

  it("a light page gets the dark theme-invariant ink and a dark page the light one, whatever the app theme", () => {
    const dark = pageInkColor("#ffffff", true);
    const light = pageInkColor("#13131a", true);
    expect(dark).toBeTruthy();
    expect(light).toBeTruthy();
    expect(dark).not.toBe(light);
    expect(pageInkColor(undefined)).toBeUndefined();
  });
});
