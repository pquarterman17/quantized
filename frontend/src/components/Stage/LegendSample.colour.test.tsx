// The legend swatch of a coloured curve (wave 53): no line, the curve's glyph in the top colour of its scale; a plain curve's swatch is untouched.
import { render } from "@testing-library/react";
import { beforeAll, describe, expect, it } from "vitest";

import { loadMarks } from "../../lib/marksLoader";
import LegendSample from "./LegendSample";

beforeAll(async () => { await loadMarks(); });
const svg = (style: object) => render(<LegendSample color="#123456" style={style} />).container.querySelector("svg")!;

describe("LegendSample of a coloured curve", () => {
  it("is a disc in the row's text colour with no line when nothing was chosen", () => {
    const s = svg({ colorBy: 2 });
    expect(s.getAttribute("data-line")).toBe("false");
    const c = s.querySelector("circle")!;
    expect(c.getAttribute("fill")).toBe("currentColor");
    expect(c.getAttribute("stroke")).toBe("currentColor");
  });

  it("is the chosen glyph, open when its inside is open, in the text colour whatever the scale", () => {
    const sq = svg({ colorBy: 2, marker: true, markerShape: "square", markerSize: 9 });
    expect(sq.getAttribute("data-marker")).toBe("square");
    expect(sq.querySelector("polygon")?.getAttribute("fill")).toBe("currentColor");
    const open = svg({ colorBy: 2, colorScale: { palette: { name: "plasma", reverse: true } }, marker: true, markerShape: "triangle", markerFill: "hollow" });
    const poly = open.querySelector("polygon")!;
    expect(poly.getAttribute("fill")).toBe("none");
    expect(poly.getAttribute("stroke")).toBe("currentColor");
  });

  it("a curve with no colour by keeps its swatch: the line in the series colour", () => {
    const s = svg({ marker: true });
    expect(s.getAttribute("data-line")).toBe("true");
    expect(s.querySelector("line")?.getAttribute("stroke")).toBe("#123456");
  });
});
