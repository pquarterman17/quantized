// Gap audit 2 #6: the legend swatch draws the canvas' open / solid symbol.

import { render } from "@testing-library/react";
import { describe, expect, it } from "vitest";

import LegendSample from "./LegendSample";

describe("LegendSample marker interior", () => {
  it("hollow leaves circle and closed glyphs unfilled; solid fills the circle", () => {
    const fillOf = (markerFill: "hollow" | "solid" | undefined, markerShape: "circle" | "square") => {
      const { container, unmount } = render(
        <LegendSample color="#f00" style={{ marker: true, markerShape, markerFill }} />,
      );
      const el = container.querySelector(markerShape === "circle" ? "circle" : "rect");
      const fill = el?.getAttribute("fill");
      unmount();
      return fill;
    };
    expect(fillOf("hollow", "circle")).toBe("none");
    expect(fillOf("hollow", "square")).toBe("none");
    expect(fillOf("solid", "circle")).toBe("#f00");
    expect(fillOf(undefined, "circle")).toBe("#f00"); // the default circle is filled, as the canvas and the export draw it
    expect(fillOf(undefined, "square")).toBe("#f00");
  });
});

describe("LegendSample line transparency (plan item 55)", () => {
  it("fades the line stroke and not the symbol; an unfaded or bar swatch is as before", () => {
    const { container } = render(<LegendSample color="#f00" style={{ marker: true, lineAlpha: 0.4 }} />);
    expect(container.querySelector("line")?.getAttribute("stroke-opacity")).toBe("0.4");
    expect(container.querySelector("circle")?.getAttribute("stroke-opacity")).toBeNull();
    const plain = render(<LegendSample color="#f00" style={{ marker: true }} />);
    expect(plain.container.querySelector("line")?.hasAttribute("stroke-opacity")).toBe(false);
    const bars = render(<LegendSample color="#f00" style={{ bars: true, lineAlpha: 0.4 }} />);
    expect(bars.container.querySelector("line")?.hasAttribute("stroke-opacity")).toBe(false);
  });
});
