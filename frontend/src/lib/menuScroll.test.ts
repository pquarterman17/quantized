import { describe, expect, it } from "vitest";

import { scrollKeepsMenu } from "./menuScroll";

function panel(): HTMLElement {
  const aside = document.createElement("aside");
  aside.className = "qzk-inspector";
  aside.getBoundingClientRect = () => ({ left: 900, right: 1200, top: 0, bottom: 700 }) as DOMRect;
  return aside;
}

describe("scrollKeepsMenu", () => {
  it("keeps a menu up while the Format panel scrolls under a menu anchored on the graph", () => {
    expect(scrollKeepsMenu(panel(), 400, 300)).toBe(true);
  });

  it("closes a menu anchored inside the panel when the panel scrolls", () => {
    expect(scrollKeepsMenu(panel(), 1000, 300)).toBe(false);
  });

  it("keeps the menu's own scrolling and closes on any other", () => {
    const own = document.createElement("div");
    own.className = "qzk-ctx";
    expect(scrollKeepsMenu(own, 0, 0)).toBe(true);
    expect(scrollKeepsMenu(document.createElement("div"), 0, 0)).toBe(false);
    expect(scrollKeepsMenu(document, 0, 0)).toBe(false);
  });
});
