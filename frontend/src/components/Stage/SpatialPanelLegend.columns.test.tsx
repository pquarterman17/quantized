import { render } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";

import SpatialPanelLegend from "./SpatialPanelLegend";

const entries = ["Nuclear", "40 Oe", "13 Oe", "7 kOe"].map((label, i) => ({ label, displayIndex: i }));

describe("a legend row too wide for its panel", () => {
  afterEach(() => vi.restoreAllMocks());

  it("takes fewer columns until no entry breaks onto two lines", () => {
    // jsdom lays nothing out: an entry is two lines tall while the legend has more than two columns
    vi.spyOn(HTMLElement.prototype, "offsetHeight", "get").mockImplementation(function (this: HTMLElement) {
      return Number(this.closest<HTMLElement>("[data-lg-n]")?.style.getPropertyValue("--qz-lg-n") ?? 4) > 2 ? 30 : 12;
    });
    vi.spyOn(window, "getComputedStyle").mockReturnValue({ fontSize: "10px" } as CSSStyleDeclaration);
    const view = render(<SpatialPanelLegend entries={entries} frameXY={[0.1, 0.1]} columns={4} />);
    expect(view.container.style.getPropertyValue("--qz-lg-n")).toBe("2"); // said on the element that holds the box
    expect([...view.container.querySelectorAll(".it")].map((e) => e.textContent)).toEqual(entries.map((e) => e.label)); // in the given order
  });
});
