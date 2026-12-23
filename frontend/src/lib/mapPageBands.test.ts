import { describe, expect, it } from "vitest";
import { normalize, type RGB, sampleColormap } from "./colormap";
import { pagePaletteInUse, resolveCmap } from "./mapLook";
import { bandEdges, reverseBands, stepStops, type StepStops } from "./mapPageView";

const R: RGB = [255, 0, 0];
const G: RGB = [0, 255, 0];
const B: RGB = [0, 0, 255];
const paint = (levels: number[], colors: RGB[]) => {
  const stops = stepStops({ edges: bandEdges(levels, colors.length) as number[], colors });
  return (v: number) => sampleColormap(stops, normalize(v, levels[0], levels[levels.length - 1], false) as number);
};

describe("banded page scale", () => {
  it("gives a value on a level the band above it, and the top level the last band", () => {
    const at = paint([-1, 0, 1, 2], [R, G, B]);
    expect([-1, -0.001, 0, 0.999, 1, 2].map(at)).toEqual([R, R, G, G, B, B]);
  });

  it("follows typed and log levels", () => {
    const at = paint([0.1, 1, 10, 100], [R, G, B]);
    expect([0.5, 0.9, 1.1, 9.9, 10.1, 99].map(at)).toEqual([R, R, G, G, B, B]);
  });

  it("is exact at every level of 600 even bands", () => {
    const colors = Array.from({ length: 600 }, (_, i): RGB => [i % 256, Math.floor(i / 256), 0]);
    const levels = Array.from({ length: 601 }, (_, i) => -0.3 + (i * 6.8) / 600);
    const at = paint(levels, colors);
    colors.forEach((c, i) => expect(at((levels[i] + levels[i + 1]) / 2)).toEqual(c));
  });

  it("refuses levels that do not fit the colours", () => {
    expect(bandEdges([0, 1], 2)).toBeNull();
    expect(bandEdges([0, 1, 1], 2)).toBeNull();
    expect(bandEdges([0, Number.NaN, 2], 2)).toBeNull();
  });

  it("stays bands when the palette is reversed", () => {
    const page = stepStops({ edges: [0, 0.25, 1], colors: [R, G] });
    const want = reverseBands({ edges: [0, 0.25, 1], colors: [R, G] });
    expect(want).toEqual({ edges: [0, 0.75, 1], colors: [G, R] });
    const look = { reverse: true };
    expect((resolveCmap("viridis", page, look) as StepStops).bands).toEqual(want);
    expect((pagePaletteInUse("viridis", page, { palette: look }) as StepStops).bands).toEqual(want);
  });
});
