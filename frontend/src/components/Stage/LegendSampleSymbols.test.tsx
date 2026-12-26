// A kind swatch, a text symbol and a hollow symbol sit in the middle of a legend swatch of any length (`lenEm`).

import { render } from "@testing-library/react";
import { beforeAll, describe, expect, it } from "vitest";

import { loadMarks } from "../../lib/marksLoader";
import type { SeriesStyle } from "../../lib/types";
import LegendSample from "./LegendSample";

beforeAll(async () => {
  await loadMarks();
});

const wideOf = (lenEm: number) => Math.round(lenEm * 15);
const swatch = (style: SeriesStyle, lenEm: number) => render(<LegendSample color="#f00" style={style} lenEm={lenEm} />).container;

/** The horizontal middle of a polygon's points. */
function middle(points: string): number {
  const xs = points.split(" ").map((p) => Number(p.split(",")[0]));
  return (Math.min(...xs) + Math.max(...xs)) / 2;
}

describe.each([0.8, 1.6, 4])("a legend swatch %s em long", (lenEm) => {
  const mid = wideOf(lenEm) / 2;

  it("centres one of Origin's other shapes", () => {
    for (const markerKind of ["hexagon", "lefttriangle", "fivestar"] as const) {
      const c = swatch({ marker: true, markerKind, markerShape: "circle", markerSize: 8 }, lenEm);
      expect(middle(c.querySelector("polygon")!.getAttribute("points")!)).toBeCloseTo(markerKind === "lefttriangle" ? mid : mid, 0);
    }
    const bar = swatch({ marker: true, markerKind: "hbar", markerShape: "plus", markerSize: 8 }, lenEm);
    expect(middle(bar.querySelector("polyline")!.getAttribute("points")!)).toBeCloseTo(mid, 6);
  });

  it("centres a text symbol and a hollow symbol", () => {
    const text = swatch({ marker: true, markerText: "A", markerTextFont: "serif" }, lenEm);
    expect(Number(text.querySelector("text")!.getAttribute("x"))).toBe(mid);
    expect(text.querySelector("text")!.getAttribute("style")).toContain("serif");
    const hollow = swatch({ marker: true, markerShape: "circle", markerFill: "hollow" }, lenEm);
    expect(Number(hollow.querySelector("circle")!.getAttribute("cx"))).toBe(mid);
    expect(hollow.querySelector("circle")!.getAttribute("fill")).toBe("none");
    const sq = swatch({ marker: true, markerShape: "square", markerFill: "hollow" }, lenEm);
    const r = sq.querySelector("rect")!;
    expect(Number(r.getAttribute("x")) + Number(r.getAttribute("width")) / 2).toBe(mid);
  });

  it("centres a symbol with an inside: the body, the clipped overlay in the edge colour and the outline", () => {
    for (const markerInterior of ["halfleft", "plus", "dot"] as const) {
      const c = swatch({ marker: true, markerShape: "square", markerSize: 8, markerInterior, markerEdge: "#000000", markerFillColor: "#ffaa00" }, lenEm);
      const polys = [...c.querySelectorAll("polygon")];
      expect(polys.length).toBe(3); // the body, the clip's copy and the outline
      for (const p of polys) expect(middle(p.getAttribute("points")!)).toBeCloseTo(mid, 6);
      expect(c.querySelector("clipPath")).not.toBeNull();
      expect(c.querySelector("g[clip-path]")!.innerHTML).toContain("#000000"); // the overlay is the edge colour
      expect(polys[0].getAttribute("fill")).toBe("#ffaa00"); // the body is the fill colour
    }
    const kind = swatch({ marker: true, markerKind: "hexagon", markerShape: "circle", markerSize: 8, markerInterior: "cross" }, lenEm);
    expect(middle(kind.querySelector("polygon")!.getAttribute("points")!)).toBeCloseTo(mid, 6);
    const circle = swatch({ marker: true, markerShape: "circle", markerSize: 8, markerInterior: "halfright" }, lenEm);
    expect(Number(circle.querySelector("circle")!.getAttribute("cx"))).toBe(mid);
    // an open shape has no inside: the plain swatch
    expect(swatch({ marker: true, markerShape: "plus", markerInterior: "dot" }, lenEm).querySelector("clipPath")).toBeNull();
  });
});

it("gives swatches of another length or size a clip of their own", () => {
  const idOf = (markerSize: number, lenEm: number) =>
    swatch({ marker: true, markerShape: "square", markerSize, markerInterior: "plus" }, lenEm).querySelector("clipPath")!.id;
  expect(idOf(8, 1.6)).toBe(idOf(8, 1.6));
  expect(idOf(8, 4)).not.toBe(idOf(8, 1.6));
});

it("draws no outline round a symbol that has no edge, so a see-through one stays faint (F-1612)", () => {
  const faint = swatch({ marker: true, markerShape: "square", markerAlpha: 0.05, markerEdgeWidth: 0 }, 1.6).querySelector("rect")!;
  expect(faint.getAttribute("stroke-width")).toBe("0");
  expect(faint.getAttribute("fill-opacity")).toBe("0.05");
  expect(swatch({ marker: true, markerShape: "square" }, 1.6).querySelector("rect")!.getAttribute("stroke-width")).toBe("1.5");
});
